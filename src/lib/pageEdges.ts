/**
 * A branded public page (a customer form, a Tables guest page) owns the whole screen, edges
 * included. While it is shown:
 *   - the colour behind it (what an overscroll at the bottom reveals) is the page's own colour;
 *   - the status bar takes the colour of whatever sits at the top edge (Safari tints its bar with
 *     theme-color; inside the iOS app the status bar text turns light or dark to match);
 *   - when the top edge and the page differ (a dark header over a light page), the rubber band is
 *     off, so pulling down never reveals a strip in the other colour.
 * Everything is put back when the page goes. Pure helpers are exported for tests.
 */
import { useEffect, type RefObject } from 'react';
import { isNative, nativeBridge } from './native';

const TRANSPARENT = /^(transparent|rgba\(0,\s*0,\s*0,\s*0\))$/;

/** [r, g, b] in 0–255 from a computed colour ("rgb(…)", "rgba(…)", "color(srgb …)"); null if unknown or see-through. */
export function parseColor(value: string | null | undefined): [number, number, number] | null {
  if (!value) return null;
  const v = value.trim();
  if (TRANSPARENT.test(v)) return null;
  let m = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/.exec(v);
  if (m) {
    const a = m[4] === undefined ? 1 : m[4].endsWith('%') ? Number(m[4].slice(0, -1)) / 100 : Number(m[4]);
    return a < 0.5 ? null : [Number(m[1]), Number(m[2]), Number(m[3])];
  }
  m = /^color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+%?))?\s*\)$/.exec(v);
  if (m) {
    const a = m[4] === undefined ? 1 : m[4].endsWith('%') ? Number(m[4].slice(0, -1)) / 100 : Number(m[4]);
    return a < 0.5 ? null : [Number(m[1]) * 255, Number(m[2]) * 255, Number(m[3]) * 255];
  }
  m = /^#([0-9a-f]{6})$/i.exec(v);
  if (m) { const n = parseInt(m[1], 16); return [n >> 16, (n >> 8) & 255, n & 255]; }
  return null;
}

export const toHex = ([r, g, b]: [number, number, number]) => `#${[r, g, b].map((c) => Math.round(Math.min(255, Math.max(0, c))).toString(16).padStart(2, '0')).join('')}`;

/** Dark enough that the status bar should show light text (relative luminance under ~0.4). */
export function isDark([r, g, b]: [number, number, number]): boolean {
  const lin = (c: number) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b) < 0.4;
}

/** The solid colour actually painted at a point: the first ancestor with a background, an image counting as dark. */
function paintedAt(x: number, y: number, fallback: [number, number, number]): [number, number, number] {
  for (let el = document.elementFromPoint(x, y); el && el !== document.documentElement; el = el.parentElement) {
    if (el instanceof HTMLImageElement || el instanceof HTMLVideoElement) return [17, 17, 17];
    const s = getComputedStyle(el);
    const c = parseColor(s.backgroundColor);
    if (c) return c;
    if (s.backgroundImage && s.backgroundImage !== 'none' && /url\(/.test(s.backgroundImage)) return [17, 17, 17];
  }
  return fallback;
}

export function usePageEdges(ref: RefObject<HTMLElement | null>, key: unknown) {
  useEffect(() => {
    const page = ref.current;
    if (!page || typeof document === 'undefined') return;
    const html = document.documentElement;
    const body = document.body;
    const metas = Array.from(document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]'));
    const saved = { html: html.style.backgroundColor, body: body.style.backgroundColor, metas: metas.map((m) => m.content) };
    let pulled = false;
    let native: boolean | null = null;

    const apply = () => {
      const pageColor = parseColor(getComputedStyle(page).backgroundColor);
      if (!pageColor) return;
      const hex = toHex(pageColor);
      html.style.backgroundColor = hex;
      body.style.backgroundColor = hex;
      // Just below the status bar: what the eye reads as the top of the page.
      const safeTop = parseFloat(getComputedStyle(html).getPropertyValue('--fz-safe-top')) || 0;
      const top = paintedAt(window.innerWidth / 2, Math.max(1, safeTop + 1), pageColor);
      metas.forEach((m) => { m.content = toHex(top); });
      const differs = toHex(top) !== hex;
      html.classList.toggle('fz-edge-locked', differs);
      pulled = differs;
      const dark = isDark(top);
      if (isNative() && dark !== native) {
        native = dark;
        void nativeBridge().then((b) => b.statusBar(dark)).catch(() => undefined);
      }
    };
    // After the first paint, and again when the page's own colours or size change.
    const frame = requestAnimationFrame(apply);
    const late = window.setTimeout(apply, 600);
    window.addEventListener('resize', apply);
    const scheme = window.matchMedia?.('(prefers-color-scheme: dark)');
    scheme?.addEventListener?.('change', apply);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(late);
      window.removeEventListener('resize', apply);
      scheme?.removeEventListener?.('change', apply);
      html.style.backgroundColor = saved.html;
      body.style.backgroundColor = saved.body;
      metas.forEach((m, i) => { m.content = saved.metas[i]; });
      if (pulled) html.classList.remove('fz-edge-locked');
      if (native !== null && isNative()) void nativeBridge().then((b) => b.statusBar(null)).catch(() => undefined);
    };
  }, [ref, key]);
}
