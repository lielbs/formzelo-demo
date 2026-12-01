/**
 * Sends the account holders' push notifications (supabase/migrations/20261201120000_account_push.sql)
 * to Apple directly (APNs, HTTP/2), with Web Crypto only: no SDK, no third-party push service.
 *
 * Authentication is a provider token (JWT, ES256) signed with the team's .p8 key. The key, its id
 * and the team id are Supabase secrets; without them nothing is claimed and nothing is sent.
 * Apple asks for a token to be reused for 20–60 minutes, so its "issued at" is the start of the
 * current half hour: every run inside that half hour presents the same claims.
 *
 * Safe to call any number of times: each row is claimed in the database before it is sent.
 */

export interface ApnsConfig {
  /** The .p8 file's contents (PKCS#8 PEM). */
  keyP8: string;
  /** The key's 10-character id from the Apple Developer site. */
  keyId: string;
  /** The 10-character Team ID. */
  teamId: string;
  /** The app's bundle id. */
  topic: string;
  /** api.push.apple.com (TestFlight and App Store builds); the sandbox host only for Xcode debug builds. */
  host?: string;
}

export interface PushRow { id: string; token: string; kind: string; title: string; body: string; path: string; collapseId: string | null }
export type Outcome = 'sent' | 'gone' | 'failed';
export interface RunResult { configured: boolean; claimed: number; sent: number; gone: number; failed: number }

export interface ApnsDeps {
  /** Calls a database function with the service role. */
  rpc: (fn: string, args: Record<string, unknown>) => Promise<unknown>;
  fetch: typeof fetch;
  config: ApnsConfig | null;
  now?: () => number;
}

export const PRODUCTION_HOST = 'https://api.push.apple.com';
const ID = /^[A-Z0-9]{10}$/;
const TOPIC = /^[A-Za-z0-9.-]{3,155}$/;

/** The configuration from the function's secrets, or null when any part is missing or malformed. */
export function apnsConfigFrom(env: (name: string) => string | undefined): ApnsConfig | null {
  const keyP8 = (env('APNS_KEY_P8') ?? '').replace(/\\n/g, '\n').trim();
  const keyId = (env('APNS_KEY_ID') ?? '').trim();
  const teamId = (env('APNS_TEAM_ID') ?? '').trim();
  const topic = (env('APNS_TOPIC') ?? 'com.rockstackds.formangle').trim();
  if (!keyP8.includes('PRIVATE KEY') || !ID.test(keyId) || !ID.test(teamId) || !TOPIC.test(topic)) return null;
  return { keyP8, keyId, teamId, topic };
}

const b64url = (bytes: Uint8Array) => {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const text = (s: string) => new TextEncoder().encode(s);

function pemBody(pem: string): ArrayBuffer {
  const base64 = pem.replace(/-----(BEGIN|END) [A-Z ]+-----/g, '').replace(/\s+/g, '');
  const bin = atob(base64);
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out.buffer as ArrayBuffer;
}

/** Start of the current half hour, in seconds: the token's "issued at". */
export const issuedAt = (nowSeconds: number) => nowSeconds - (nowSeconds % 1800);

/** The provider token for this half hour. */
export async function apnsJwt(config: ApnsConfig, nowSeconds = Math.floor(Date.now() / 1000)): Promise<string> {
  const header = b64url(text(JSON.stringify({ alg: 'ES256', kid: config.keyId })));
  const claims = b64url(text(JSON.stringify({ iss: config.teamId, iat: issuedAt(nowSeconds) })));
  const key = await crypto.subtle.importKey('pkcs8', pemBody(config.keyP8), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  // Web Crypto returns the raw r||s signature, which is exactly the JWS ES256 form.
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, text(`${header}.${claims}`)));
  return `${header}.${claims}.${b64url(sig)}`;
}

/** The request for one notification. The path rides along for the app to open on tap. */
export function apnsRequest(row: PushRow, config: ApnsConfig, jwt: string, nowSeconds: number): { url: string; init: RequestInit } {
  const headers: Record<string, string> = {
    authorization: `bearer ${jwt}`,
    'apns-topic': config.topic,
    'apns-push-type': 'alert',
    'apns-priority': '10',
    // Not delivered within the hour (phone off): drop it, a stale "new booking" helps no one.
    'apns-expiration': String(nowSeconds + 3600),
    'content-type': 'application/json',
  };
  if (row.collapseId) headers['apns-collapse-id'] = row.collapseId.slice(0, 64);
  const payload = { aps: { alert: { title: row.title, body: row.body }, sound: 'default', 'thread-id': row.kind }, path: row.path };
  return {
    url: `${config.host ?? PRODUCTION_HOST}/3/device/${encodeURIComponent(row.token)}`,
    init: { method: 'POST', headers, body: JSON.stringify(payload) },
  };
}

/** What Apple's answer means for the row: delivered, the device is gone for good, or try again. */
export function outcomeFor(status: number, reason: string | undefined): Outcome {
  if (status === 200) return 'sent';
  if (status === 410) return 'gone';
  if (status === 400 && (reason === 'BadDeviceToken' || reason === 'DeviceTokenNotForTopic')) return 'gone';
  return 'failed';
}

/** A rejected provider token (wrong key, team or clock) fails every request: stop the run there. */
const isAuthFailure = (status: number) => status === 403;

export async function runPushNotifications(deps: ApnsDeps): Promise<RunResult> {
  const result: RunResult = { configured: deps.config !== null, claimed: 0, sent: 0, gone: 0, failed: 0 };
  if (!deps.config) return result;
  const config = deps.config;
  const nowSeconds = Math.floor((deps.now?.() ?? Date.now()) / 1000);
  const jwt = await apnsJwt(config, nowSeconds);
  const due = (await deps.rpc('push_claim', { p_limit: 100 }) as PushRow[] | null) ?? [];
  result.claimed = due.length;
  let stopped = false;

  const one = async (row: PushRow) => {
    let outcome: Outcome = 'failed';
    if (!stopped) {
      try {
        const { url, init } = apnsRequest(row, config, jwt, nowSeconds);
        const res = await deps.fetch(url, { ...init, signal: AbortSignal.timeout(8000) });
        let reason: string | undefined;
        if (!res.ok) reason = ((await res.json().catch(() => null)) as { reason?: string } | null)?.reason;
        else await res.body?.cancel();
        if (isAuthFailure(res.status)) stopped = true;
        outcome = outcomeFor(res.status, reason);
      } catch {
        outcome = 'failed';
      }
    }
    result[outcome]++;
    await deps.rpc('push_result', { p_id: row.id, p_outcome: outcome });
  };
  for (let i = 0; i < due.length; i += 10) await Promise.all(due.slice(i, i + 10).map(one));
  return result;
}
