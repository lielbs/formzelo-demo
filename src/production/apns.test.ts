import { describe, expect, it, vi } from 'vitest';
import {
  apnsConfigFrom, apnsJwt, apnsRequest, issuedAt, outcomeFor, runPushNotifications,
  type ApnsConfig, type PushRow,
} from '../../supabase/functions/_shared/apns';

/** A throwaway P-256 key in the .p8 format Apple hands out (PKCS#8 PEM). */
async function testKey() {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']) as CryptoKeyPair;
  const der = new Uint8Array(await crypto.subtle.exportKey('pkcs8', pair.privateKey));
  let bin = '';
  for (const b of der) bin += String.fromCharCode(b);
  const pem = `-----BEGIN PRIVATE KEY-----\n${btoa(bin).replace(/(.{64})/g, '$1\n')}\n-----END PRIVATE KEY-----`;
  return { pem, publicKey: pair.publicKey };
}
const fromB64url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const json = (s: string) => JSON.parse(new TextDecoder().decode(fromB64url(s)));

const row = (over: Partial<PushRow> = {}): PushRow => ({
  id: 'row-1', token: 'a'.repeat(64), kind: 'booking_new', title: 'מסעדת הדמו',
  body: 'הזמנה חדשה · מחר 20:30 · 4 סועדים', path: '/app/tables/v1/live?date=2026-12-05&r=r1', collapseId: 'r:r1', ...over,
});
const NOW = 1_764_590_000; // seconds

describe('configuration from secrets', () => {
  const env = (vars: Record<string, string>) => (name: string) => vars[name];
  it('needs the key, its id and the team id; the bundle id defaults to the app', async () => {
    const { pem } = await testKey();
    expect(apnsConfigFrom(env({}))).toBeNull();
    expect(apnsConfigFrom(env({ APNS_KEY_P8: pem, APNS_KEY_ID: 'ABC123DEFG' }))).toBeNull();
    expect(apnsConfigFrom(env({ APNS_KEY_P8: pem, APNS_KEY_ID: 'short', APNS_TEAM_ID: 'TEAM123456' }))).toBeNull();
    const config = apnsConfigFrom(env({ APNS_KEY_P8: pem.replace(/\n/g, '\\n'), APNS_KEY_ID: 'ABC123DEFG', APNS_TEAM_ID: 'TEAM123456' }));
    expect(config).toMatchObject({ keyId: 'ABC123DEFG', teamId: 'TEAM123456', topic: 'com.rockstackds.formangle' });
    expect(config?.keyP8).toContain('\n'); // a secret pasted with literal \n still reads as PEM
  });
});

describe('provider token', () => {
  it('is an ES256 JWT with the key id and team, issued at the start of the half hour, and verifies', async () => {
    const { pem, publicKey } = await testKey();
    const config: ApnsConfig = { keyP8: pem, keyId: 'ABC123DEFG', teamId: 'TEAM123456', topic: 'com.rockstackds.formangle' };
    const jwt = await apnsJwt(config, NOW);
    const [h, c, s] = jwt.split('.');
    expect(json(h!)).toEqual({ alg: 'ES256', kid: 'ABC123DEFG' });
    expect(json(c!)).toEqual({ iss: 'TEAM123456', iat: issuedAt(NOW) });
    expect(issuedAt(NOW) % 1800).toBe(0);
    expect(NOW - issuedAt(NOW)).toBeLessThan(1800);
    const ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, publicKey, fromB64url(s!), new TextEncoder().encode(`${h}.${c}`));
    expect(ok).toBe(true);
    // Every run in the same half hour presents the same claims (Apple: no new token within 20 minutes).
    expect((await apnsJwt(config, NOW + 60)).split('.')[1]).toBe(c);
  });
});

describe('request', () => {
  const config: ApnsConfig = { keyP8: '', keyId: 'ABC123DEFG', teamId: 'TEAM123456', topic: 'com.rockstackds.formangle' };
  it('is an alert to the production host with the path to open, expiring in an hour', () => {
    const { url, init } = apnsRequest(row(), config, 'jwt', NOW);
    expect(url).toBe(`https://api.push.apple.com/3/device/${'a'.repeat(64)}`);
    const headers = init.headers as Record<string, string>;
    expect(headers).toMatchObject({
      authorization: 'bearer jwt', 'apns-topic': 'com.rockstackds.formangle', 'apns-push-type': 'alert',
      'apns-priority': '10', 'apns-expiration': String(NOW + 3600), 'apns-collapse-id': 'r:r1',
    });
    const body = JSON.parse(String(init.body));
    expect(body).toEqual({
      aps: { alert: { title: 'מסעדת הדמו', body: 'הזמנה חדשה · מחר 20:30 · 4 סועדים' }, sound: 'default', 'thread-id': 'booking_new' },
      path: '/app/tables/v1/live?date=2026-12-05&r=r1',
    });
  });

  it('carries nothing about the guest beyond what the database wrote', () => {
    const { init } = apnsRequest(row({ collapseId: null }), config, 'jwt', NOW);
    expect((init.headers as Record<string, string>)['apns-collapse-id']).toBeUndefined();
    expect(Object.keys(JSON.parse(String(init.body)))).toEqual(['aps', 'path']);
  });
});

describe("Apple's answers", () => {
  it('map to sent, gone (device removed) or try again', () => {
    expect(outcomeFor(200, undefined)).toBe('sent');
    expect(outcomeFor(410, 'Unregistered')).toBe('gone');
    expect(outcomeFor(400, 'BadDeviceToken')).toBe('gone');
    expect(outcomeFor(400, 'DeviceTokenNotForTopic')).toBe('gone');
    expect(outcomeFor(400, 'PayloadTooLarge')).toBe('failed');
    expect(outcomeFor(403, 'ExpiredProviderToken')).toBe('failed');
    expect(outcomeFor(429, 'TooManyRequests')).toBe('failed');
    expect(outcomeFor(503, 'ServiceUnavailable')).toBe('failed');
  });
});

describe('a run', () => {
  const reply = (status: number, reason?: string) => new Response(reason ? JSON.stringify({ reason }) : null, { status });

  it('claims nothing and sends nothing until the secrets are set', async () => {
    const rpc = vi.fn();
    const result = await runPushNotifications({ rpc, fetch: vi.fn(), config: null });
    expect(result).toEqual({ configured: false, claimed: 0, sent: 0, gone: 0, failed: 0 });
    expect(rpc).not.toHaveBeenCalled();
  });

  it('reports each outcome back to the database', async () => {
    const { pem } = await testKey();
    const rows = [row({ id: 'ok' }), row({ id: 'gone', token: 'b'.repeat(64) }), row({ id: 'busy', token: 'c'.repeat(64) })];
    const rpc = vi.fn(async (fn: string) => (fn === 'push_claim' ? rows : null));
    const fetch = vi.fn(async (url: string | URL | Request) => {
      const u = String(url);
      return u.endsWith('b'.repeat(64)) ? reply(410, 'Unregistered') : u.endsWith('c'.repeat(64)) ? reply(429, 'TooManyRequests') : reply(200);
    });
    const result = await runPushNotifications({
      rpc, fetch: fetch as unknown as typeof globalThis.fetch, now: () => NOW * 1000,
      config: { keyP8: pem, keyId: 'ABC123DEFG', teamId: 'TEAM123456', topic: 'com.rockstackds.formangle' },
    });
    expect(result).toEqual({ configured: true, claimed: 3, sent: 1, gone: 1, failed: 1 });
    expect(rpc).toHaveBeenCalledWith('push_claim', { p_limit: 100 });
    expect(rpc).toHaveBeenCalledWith('push_result', { p_id: 'ok', p_outcome: 'sent' });
    expect(rpc).toHaveBeenCalledWith('push_result', { p_id: 'gone', p_outcome: 'gone' });
    expect(rpc).toHaveBeenCalledWith('push_result', { p_id: 'busy', p_outcome: 'failed' });
  });

  it('stops calling Apple once the provider token is refused, and releases the rest', async () => {
    const { pem } = await testKey();
    const rows = Array.from({ length: 15 }, (_, i) => row({ id: `r${i}` }));
    const rpc = vi.fn(async (fn: string) => (fn === 'push_claim' ? rows : null));
    const fetch = vi.fn(async () => reply(403, 'InvalidProviderToken'));
    const result = await runPushNotifications({
      rpc, fetch: fetch as unknown as typeof globalThis.fetch,
      config: { keyP8: pem, keyId: 'ABC123DEFG', teamId: 'TEAM123456', topic: 'com.rockstackds.formangle' },
    });
    expect(result.failed).toBe(15);
    expect(fetch.mock.calls.length).toBeLessThanOrEqual(10); // the first batch only
    expect(rpc.mock.calls.filter(([fn]) => fn === 'push_result')).toHaveLength(15);
  });

  it('a network error is a failure to retry, not a crash', async () => {
    const { pem } = await testKey();
    const rpc = vi.fn(async (fn: string) => (fn === 'push_claim' ? [row()] : null));
    const result = await runPushNotifications({
      rpc, fetch: vi.fn(async () => { throw new TypeError('network'); }) as unknown as typeof globalThis.fetch,
      config: { keyP8: pem, keyId: 'ABC123DEFG', teamId: 'TEAM123456', topic: 'com.rockstackds.formangle' },
    });
    expect(result).toMatchObject({ claimed: 1, failed: 1 });
  });
});
