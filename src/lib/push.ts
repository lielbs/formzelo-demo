/**
 * Push notifications for account holders in the iOS app (docs/IOS_APP_STORE_PLAN_2026-12.he.md, 5.2;
 * server: supabase/migrations/20261201120000_account_push.sql). Safe to import anywhere: outside the
 * app every call is a no-op ('unavailable'), and the native plugin is only loaded inside it.
 *
 * The flow: after the first sign-in the app explains what it will send, then iOS asks once. When
 * allowed, this iPhone's token is registered for the signed-in person (again on every launch, as
 * Apple asks, since a token can change). Signing out unregisters it first.
 */
import { isNative, nativeBridge } from './native';
import { getProductionSupabaseClient } from '../production/supabaseClient';

export type PushKind = 'booking_new' | 'booking_changed' | 'waitlist' | 'requests';
export type PushPermission = 'granted' | 'denied' | 'prompt' | 'unavailable';
export interface PushSettings {
  devices: number;
  preferences: Record<PushKind, boolean>;
  /** The person can open a Tables venue (bookings and waitlist apply). */
  tables: boolean;
  /** The person can open requests. */
  requests: boolean;
}

const TOKEN_KEY = 'fz-push-token';
const OFFERED_KEY = 'fz-push-offered';

async function call<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const client = await getProductionSupabaseClient();
  const { data, error } = await client.rpc(fn as never, args as never);
  if (error) throw new Error('לא הצלחנו לעדכן את ההתראות. נסו שוב.');
  return data as T;
}

export async function pushPermission(): Promise<PushPermission> {
  if (!isNative()) return 'unavailable';
  try { return await (await nativeBridge()).pushPermission(); } catch { return 'unavailable'; }
}

/** Tells the server that this iPhone belongs to whoever is signed in now. */
async function registerThisDevice(): Promise<void> {
  const b = await nativeBridge();
  const token = await b.pushToken();
  await call('push_register_device', { p_token: token });
  await b.prefs.set(TOKEN_KEY, token);
}

/** The explainer's and the settings screen's button: iOS asks, and if allowed this iPhone is registered. */
export async function enablePush(): Promise<PushPermission> {
  if (!isNative()) return 'unavailable';
  const b = await nativeBridge();
  await b.prefs.set(OFFERED_KEY, '1');
  const permission = await b.pushRequestPermission();
  if (permission === 'granted') await registerThisDevice();
  return permission;
}

/** On launch and sign-in: when notifications are allowed, (re)register this iPhone. */
export async function syncPush(): Promise<void> {
  if ((await pushPermission()) !== 'granted') return;
  await registerThisDevice();
}

/** Whether to show the explainer: in the app, before iOS has asked, and only once. */
export async function shouldOfferPush(): Promise<boolean> {
  if (!isNative()) return false;
  const b = await nativeBridge();
  if (await b.prefs.get(OFFERED_KEY)) return false;
  return (await b.pushPermission()) === 'prompt';
}

export async function dismissPushOffer(): Promise<void> {
  if (!isNative()) return;
  await (await nativeBridge()).prefs.set(OFFERED_KEY, '1');
}

/** Before signing out: this iPhone stops receiving the person's alerts. Never blocks signing out. */
export async function forgetThisDevice(): Promise<void> {
  if (!isNative()) return;
  try {
    const b = await nativeBridge();
    const token = await b.prefs.get(TOKEN_KEY);
    if (!token) return;
    await b.prefs.remove(TOKEN_KEY);
    await call('push_unregister_device', { p_token: token });
  } catch {
    // Offline or already signed out: the server forgets the device when Apple reports it gone, or
    // when the next person to sign in on this iPhone registers it.
  }
}

export const loadPushSettings = () => call<PushSettings>('push_settings', {});
export const setPushPreference = (kind: PushKind, enabled: boolean) =>
  call<PushSettings>('push_update_preference', { p_kind: kind, p_enabled: enabled });

/** Opens Formangle's page in iOS Settings (to turn notifications back on). */
export function openPushSettings(): void {
  if (isNative()) void nativeBridge().then((b) => b.openAppSettings()).catch(() => undefined);
}

/** Only the app's own screens: whatever a payload says, a tap can never leave the app. */
export function safeAppPath(path: unknown): string | null {
  if (typeof path !== 'string' || path.length > 300 || path.includes('//')) return null;
  return /^\/app(\/[A-Za-z0-9/_?&=.:-]*)?$/.test(path) ? path : null;
}

// A tap can arrive before the screens are ready (the app was closed): the latest one waits.
let pending: string | null = null;
let listener: ((path: string) => void) | null = null;
let wired = false;

/** Calls `open` with the screen a tapped notification asks for. Returns the unsubscribe. */
export function onPushOpen(open: (path: string) => void): () => void {
  if (isNative() && !wired) {
    wired = true;
    void nativeBridge().then((b) => b.onPushTap((raw) => {
      const path = safeAppPath(raw);
      if (!path) return;
      if (listener) listener(path);
      else pending = path;
    })).catch(() => undefined);
  }
  listener = open;
  if (pending) { const path = pending; pending = null; open(path); }
  return () => { if (listener === open) listener = null; };
}
