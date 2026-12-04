/**
 * The iOS app (docs/IOS_APP_STORE_PLAN_2026-12.he.md). Two questions, kept apart on purpose:
 *
 * - NATIVE_BUILD: is this the app's build (`npm run build:native`)? A build-time constant, so every
 *   branch on it disappears from the web build. Structural choices hang on it (which routes exist,
 *   which site chrome shows), which also lets the browser tests open the app build.
 * - isNative(): is the Capacitor shell actually around this page right now? Only then are native
 *   plugins called. The plugin code lives in src/native/bridge.ts and is loaded on first use, so
 *   the web never downloads it.
 *
 * Every helper here is safe to call anywhere: on the web it does nothing, or what the web did before.
 */
export const NATIVE_BUILD = import.meta.env.VITE_NATIVE === '1';

type CapacitorGlobal = { isNativePlatform?: () => boolean };

export function isNative(): boolean {
  if (!NATIVE_BUILD || typeof window === 'undefined') return false;
  return !!(window as { Capacitor?: CapacitorGlobal }).Capacitor?.isNativePlatform?.();
}

type Bridge = typeof import('../native/bridge');
let bridge: Promise<Bridge> | null = null;
/**
 * The native plugins, loaded once. Only call after isNative(). The import sits behind the build flag
 * itself, so the web build drops the bridge (and Capacitor) entirely.
 */
export const nativeBridge = (): Promise<Bridge> => (bridge ??= import.meta.env.VITE_NATIVE === '1' ? import('../native/bridge') : Promise.reject(new Error('Not the iOS app')));

export type HapticKind = 'selection' | 'light' | 'medium' | 'success' | 'warning' | 'error';

/** A short tap of the Taptic Engine in the app; nothing on the web. Never throws, never waits. */
export function haptic(kind: HapticKind): void {
  if (!isNative()) return;
  void nativeBridge().then((b) => b.haptic(kind)).catch(() => undefined);
}

/** Session storage for Supabase Auth in the app: iOS UserDefaults, which survives what a WebView's
 *  own storage may not. Undefined on the web (supabase-js keeps using localStorage). */
export function nativeAuthStorage() {
  if (!isNative()) return undefined;
  return {
    getItem: (key: string) => nativeBridge().then((b) => b.prefs.get(key)),
    setItem: (key: string, value: string) => nativeBridge().then((b) => b.prefs.set(key, value)),
    removeItem: (key: string) => nativeBridge().then((b) => b.prefs.remove(key)),
  };
}

/**
 * The floor map's full screen in the app: while it is open the phone may turn sideways, and the
 * person turns it (the app does not force the turn: a forced turn breaks the WebView on iOS 26).
 * false goes back to portrait. Nothing on the web (no page can unlock orientation on iOS).
 */
export function nativeLandscape(on: boolean): void {
  if (!isNative()) return;
  void nativeBridge().then((b) => b.setLandscape(on)).catch(() => undefined);
}

/** Starts the app-only behaviour once at launch (external links, refresh on return, keyboard). */
export function startNative(): void {
  if (!isNative()) return;
  void nativeBridge().then((b) => b.start()).catch(() => undefined);
}

/** A file name iOS accepts: the visible name stays (Hebrew included), separators and control characters go. */
export const safeFileName = (name: string) => name.replace(/[/\\:*?"<>|\p{Cc}]+/gu, '-').slice(0, 120) || 'formangle';
