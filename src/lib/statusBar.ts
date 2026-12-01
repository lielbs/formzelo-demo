/**
 * Keeps the phone's status bar the colour of the app's top bar. index.html ships one theme-color
 * per system scheme; when a staff member picks light or dark inside the app, both follow that
 * choice until the screen unmounts, then the previous values come back.
 * In the iOS app there is no theme-color: the status bar text is set natively (light on the dark
 * bar, dark on the light one) and handed back to iOS when the screen unmounts.
 */
import { isNative, nativeBridge } from './native';

export const BAR_LIGHT = '#FDFDFD';
export const BAR_DARK = '#0E0F12';

const nativeBar = (dark: boolean | null) => {
  if (isNative()) void nativeBridge().then((b) => b.statusBar(dark)).catch(() => undefined);
};

export function forceStatusBar(dark: boolean): () => void {
  if (typeof document === 'undefined') return () => undefined;
  const list = Array.from(document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]'));
  const saved = list.map((m) => m.content);
  list.forEach((m) => { m.content = dark ? BAR_DARK : BAR_LIGHT; });
  nativeBar(dark);
  return () => {
    list.forEach((m, i) => { m.content = saved[i]; });
    nativeBar(null);
  };
}
