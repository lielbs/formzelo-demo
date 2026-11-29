/**
 * Keeps the phone's status bar the colour of the app's top bar. index.html ships one theme-color
 * per system scheme; when a staff member picks light or dark inside the app, both follow that
 * choice until the screen unmounts, then the previous values come back.
 */
export const BAR_LIGHT = '#FDFDFD';
export const BAR_DARK = '#0E0F12';

export function forceStatusBar(dark: boolean): () => void {
  if (typeof document === 'undefined') return () => undefined;
  const list = Array.from(document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]'));
  const saved = list.map((m) => m.content);
  list.forEach((m) => { m.content = dark ? BAR_DARK : BAR_LIGHT; });
  return () => list.forEach((m, i) => { m.content = saved[i]; });
}
