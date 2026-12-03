/**
 * Native plugins for the iOS app. Loaded only inside the app (src/lib/native.ts → nativeBridge()),
 * so none of this reaches the web bundle's first load.
 */
import { App } from '@capacitor/app';
import { registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { Preferences } from '@capacitor/preferences';
import { PushNotifications } from '@capacitor/push-notifications';
import { Share } from '@capacitor/share';
import { StatusBar, Style } from '@capacitor/status-bar';
import { safeFileName, type HapticKind } from '../lib/native';
import { PUBLIC_APP_URL } from '../lib/links';
import { refreshAll } from '../lib/refresh';
import { applySystemTextSize } from '../lib/textSize';

/* ── haptics ──────────────────────────────────────────────────────────────────────────────── */

export async function haptic(kind: HapticKind): Promise<void> {
  if (kind === 'selection') return Haptics.selectionChanged();
  if (kind === 'light') return Haptics.impact({ style: ImpactStyle.Light });
  if (kind === 'medium') return Haptics.impact({ style: ImpactStyle.Medium });
  const type = kind === 'success' ? NotificationType.Success : kind === 'warning' ? NotificationType.Warning : NotificationType.Error;
  return Haptics.notification({ type });
}

/* ── session storage ──────────────────────────────────────────────────────────────────────── */

export const prefs = {
  get: async (key: string) => (await Preferences.get({ key })).value,
  set: (key: string, value: string) => Preferences.set({ key, value }),
  remove: (key: string) => Preferences.remove({ key }),
};

/* ── files and links through the iOS share sheet ──────────────────────────────────────────── */

const blobToBase64 = (blob: Blob) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => { const s = String(reader.result); resolve(s.slice(s.indexOf(',') + 1)); };
  reader.onerror = () => reject(reader.error);
  reader.readAsDataURL(blob);
});


const cancelled = (e: unknown) => /cancel/i.test(String((e as Error)?.message ?? e));

/** Writes the file to the app's cache and opens the share sheet: save to Files, send, AirDrop, print. */
export async function shareFile(blob: Blob, name: string): Promise<boolean> {
  const { uri } = await Filesystem.writeFile({ path: safeFileName(name), data: await blobToBase64(blob), directory: Directory.Cache });
  try {
    await Share.share({ title: name, files: [uri] });
    return true;
  } catch (e) {
    if (cancelled(e)) return false;
    throw e;
  }
}

export async function shareLink(o: { title: string; text?: string; url: string }): Promise<boolean> {
  try {
    await Share.share({ title: o.title, text: o.text, url: o.url, dialogTitle: o.title });
    return true;
  } catch (e) {
    if (cancelled(e)) return false;
    throw e;
  }
}

/* ── printing (ios/App/App/FormanglePrintPlugin.swift) ────────────────────────────────────── */

interface FormanglePrintPlugin {
  /** Prints what the app shows now, with its print stylesheet. */
  printPage(o: { jobName: string }): Promise<{ completed: boolean }>;
  /** Prints a document of its own (loaded off screen first). */
  printHtml(o: { html: string; jobName: string }): Promise<{ completed: boolean }>;
}
const FormanglePrint = registerPlugin<FormanglePrintPlugin>('FormanglePrint');

export async function printPage(jobName: string): Promise<boolean> {
  return (await FormanglePrint.printPage({ jobName })).completed;
}

export async function printHtml(html: string, jobName: string): Promise<boolean> {
  return (await FormanglePrint.printHtml({ html, jobName })).completed;
}

/* ── orientation (ios/App/App/FormangleViewController.swift) ──────────────────────────────── */

interface FormangleOrientationPlugin {
  /** allow: landscape is allowed; turn: turn sideways now. allow false turns back to portrait. */
  setLandscape(o: { allow: boolean; turn?: boolean }): Promise<void>;
}
const FormangleOrientation = registerPlugin<FormangleOrientationPlugin>('FormangleOrientation');

export function setLandscape(allow: boolean, turn = false): Promise<void> {
  return FormangleOrientation.setLandscape({ allow, turn });
}

/* ── status bar ───────────────────────────────────────────────────────────────────────────── */

/** Light text on the dark top bar, dark text on the light one; null hands it back to iOS. */
export async function statusBar(dark: boolean | null): Promise<void> {
  await StatusBar.setStyle({ style: dark === null ? Style.Default : dark ? Style.Dark : Style.Light });
}

/* ── push notifications (APNs; the server side is supabase/functions/push-notifications) ─────── */

export type PushPermission = 'granted' | 'denied' | 'prompt';

const permissionOf = (receive: string): PushPermission =>
  receive === 'granted' ? 'granted' : receive === 'denied' ? 'denied' : 'prompt';

export async function pushPermission(): Promise<PushPermission> {
  return permissionOf((await PushNotifications.checkPermissions()).receive);
}

/** Shows iOS's own question (once per install; after that iOS answers by itself). */
export async function pushRequestPermission(): Promise<PushPermission> {
  return permissionOf((await PushNotifications.requestPermissions()).receive);
}

/** Registers with APNs and resolves with this iPhone's device token (hex). */
export async function pushToken(): Promise<string> {
  const handles: PluginListenerHandle[] = [];
  try {
    return await new Promise<string>((resolve, reject) => {
      const timer = window.setTimeout(() => reject(new Error('push registration timed out')), 20_000);
      void Promise.all([
        PushNotifications.addListener('registration', (t) => { window.clearTimeout(timer); resolve(t.value); }),
        PushNotifications.addListener('registrationError', (e) => { window.clearTimeout(timer); reject(new Error(e.error)); }),
      ]).then((h) => { handles.push(...h); return PushNotifications.register(); }).catch(reject);
    });
  } finally {
    for (const h of handles) void h.remove();
  }
}

/** Where a tapped notification asks to go (the payload's path). */
export function onPushTap(open: (path: string) => void): void {
  void PushNotifications.addListener('pushNotificationActionPerformed', (action) => {
    const path = (action.notification.data as { path?: unknown } | undefined)?.path;
    if (typeof path === 'string') open(path);
  });
}

/** The app's own page in iOS Settings (where notifications are turned back on). */
export function openAppSettings(): void {
  // Not an address of the app, so Capacitor hands it to iOS, which opens Settings → Formangle.
  window.location.href = 'app-settings:';
}

/* ── launch ───────────────────────────────────────────────────────────────────────────────── */

let started = false;

export function start(): void {
  if (started) return;
  started = true;

  // The iPhone's text size, now and whenever the app comes back (it may have changed in Settings).
  applySystemTextSize();

  // Back from the background: reload what is on screen, as a pull to refresh would. The shift screen
  // also listens to visibilitychange and reconnects its live channel by itself.
  void App.addListener('resume', () => { applySystemTextSize(); void refreshAll(); });

  // A link meant for "a new tab" that points into the app itself (/f/…, /t/…, /privacy) would ask
  // iOS to open capacitor://localhost/…, which nothing outside the app can open. Send it to the
  // public web address instead; Capacitor opens external addresses in Safari.
  document.addEventListener('click', (event) => {
    const a = (event.target as Element | null)?.closest?.('a[target="_blank"]') as HTMLAnchorElement | null;
    if (!a || !PUBLIC_APP_URL) return;
    const url = new URL(a.href, window.location.href);
    if (url.origin !== window.location.origin) return;
    event.preventDefault();
    window.open(`${PUBLIC_APP_URL}${url.pathname}${url.search}${url.hash}`, '_blank');
  }, true);
}
