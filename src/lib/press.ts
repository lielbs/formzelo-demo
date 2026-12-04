/**
 * App-like tap feedback for every control in Formangle.
 *
 * The browser's :active state is unreliable on phones (iOS Safari barely shows it, and a quick tap
 * ends before anyone sees it), so presses are animated in code: the control sinks the moment a
 * finger touches it and springs back on release, held long enough to be seen on fast taps.
 * It animates the independent `scale` property through the Web Animations API, so it never fights
 * a control's own transform or transitions. Scrolling, dragging, disabled controls, reduced motion
 * and opted-out areas (`data-no-press`) are left alone.
 */
export const PRESSABLE = [
  'button:not([disabled])',
  'a[href]',
  'summary',
  '[role="button"]:not([aria-disabled="true"])',
  '[role="radio"]',
  '[role="tab"]',
  '[role="menuitem"]',
  '[role="option"]',
  '[data-press]',
].join(',');

/** Small controls sink more than wide ones, so the motion reads the same on every size. */
export function pressScale(width: number, height: number): number {
  const area = width * height;
  if (area >= 60_000) return 0.985; // cards and large panels
  if (width >= 200) return 0.97; // full-width buttons
  if (width <= 64 && height <= 64) return 0.88; // icon buttons, chips, tabs
  return 0.94;
}

/** Floating glass controls (the tab bar's action, a bar's back button) swell under the finger, as
 *  Liquid Glass does on iOS 26; everything else sinks. */
export const GLASS_PRESSABLE = '.fz-glass, .fz-navback';
export const GLASS_PRESS_SCALE = 1.08;

/** How far a pressed control moves: glass swells, everything else sinks by its size. */
export function scaleFor(el: Element, width: number, height: number): number {
  return el.matches(GLASS_PRESSABLE) ? GLASS_PRESS_SCALE : pressScale(width, height);
}

const PRESS_IN = { duration: 120, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)', fill: 'forwards' as const };
// A settled spring with a small overshoot, like UIKit's: alive without bouncing.
const SPRING_OUT = { duration: 380, easing: 'cubic-bezier(0.25, 1.25, 0.5, 1)' };
const MIN_HOLD_MS = 90;
const MOVE_CANCEL_PX = 10;

export function installPressFeedback(doc: Document = document): () => void {
  const win = doc.defaultView;
  if (!win || typeof Element === 'undefined' || !('animate' in Element.prototype)) return () => undefined;
  if (!win.CSS?.supports?.('scale', '1')) return () => undefined;
  const reduced = win.matchMedia?.('(prefers-reduced-motion: reduce)');
  let current: { el: HTMLElement; hold: Animation; start: number; scale: number; x: number; y: number } | null = null;

  const release = () => {
    if (!current) return;
    const { el, hold, start, scale } = current;
    current = null;
    const wait = Math.max(0, MIN_HOLD_MS - (performance.now() - start));
    win.setTimeout(() => {
      el.animate([{ scale: String(scale) }, { scale: '1' }], SPRING_OUT);
      hold.cancel();
    }, wait);
  };

  const onDown = (e: PointerEvent) => {
    if (e.button !== 0 || reduced?.matches) return;
    const el = (e.target as Element | null)?.closest?.(PRESSABLE) as HTMLElement | null;
    if (!el || el.closest('[data-no-press]')) return;
    release();
    const r = el.getBoundingClientRect();
    const scale = scaleFor(el, r.width, r.height);
    current = { el, hold: el.animate([{ scale: '1' }, { scale: String(scale) }], PRESS_IN), start: performance.now(), scale, x: e.clientX, y: e.clientY };
  };
  const onMove = (e: PointerEvent) => {
    if (current && Math.hypot(e.clientX - current.x, e.clientY - current.y) > MOVE_CANCEL_PX) release();
  };

  doc.addEventListener('pointerdown', onDown, { capture: true, passive: true });
  doc.addEventListener('pointermove', onMove, { capture: true, passive: true });
  doc.addEventListener('pointerup', release, { capture: true, passive: true });
  doc.addEventListener('pointercancel', release, { capture: true, passive: true });
  win.addEventListener('blur', release);
  win.addEventListener('scroll', release, { capture: true, passive: true });
  return () => {
    doc.removeEventListener('pointerdown', onDown, { capture: true });
    doc.removeEventListener('pointermove', onMove, { capture: true });
    doc.removeEventListener('pointerup', release, { capture: true });
    doc.removeEventListener('pointercancel', release, { capture: true });
    win.removeEventListener('blur', release);
    win.removeEventListener('scroll', release, { capture: true });
  };
}

/* ── haptics on tap (the iOS app; nothing on the web) ─────────────────────────────────────── */

/** Controls that pick one of several (tabs, segments, chips, switches): the light "tick" iOS
 *  gives a picker. Every other control gets a light impact. */
const PICKERS = '[role="tab"],[role="radio"],[role="option"],[role="switch"],[aria-pressed],[aria-checked],input[type="checkbox"],input[type="radio"]';
const TAPPABLE = `${PRESSABLE},input[type="checkbox"],input[type="radio"]`;

export type TapHaptic = 'selection' | 'light';

/** Which tap a control gives, or null: opted-out areas (`data-no-haptic`) and the dock, which ticks
 *  on its own (it also ticks while a finger drags across it). */
export function tapHaptic(el: Element): TapHaptic | null {
  if (el.closest('[data-no-haptic], .fz-dock')) return null;
  if (el.matches('[disabled], [aria-disabled="true"]')) return null;
  return el.matches(PICKERS) ? 'selection' : 'light';
}

/**
 * A short tap of the Taptic Engine when a finger lifts off a control it pressed: on release, as iOS
 * does, and never for a scroll or a drag that started on one. `fire` is the native haptic
 * (a no-op outside the app).
 */
export function installTapHaptics(fire: (kind: TapHaptic) => void, doc: Document = document): () => void {
  let down: { el: Element; x: number; y: number } | null = null;
  const onDown = (e: PointerEvent) => {
    if (e.button !== 0) { down = null; return; }
    const el = (e.target as Element | null)?.closest?.(TAPPABLE) ?? null;
    down = el ? { el, x: e.clientX, y: e.clientY } : null;
  };
  const onMove = (e: PointerEvent) => {
    if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > MOVE_CANCEL_PX) down = null;
  };
  const onUp = (e: PointerEvent) => {
    const d = down;
    down = null;
    if (!d || !d.el.contains(e.target as Node)) return;
    const kind = tapHaptic(d.el);
    if (kind) fire(kind);
  };
  const cancel = () => { down = null; };
  doc.addEventListener('pointerdown', onDown, { capture: true, passive: true });
  doc.addEventListener('pointermove', onMove, { capture: true, passive: true });
  doc.addEventListener('pointerup', onUp, { capture: true, passive: true });
  doc.addEventListener('pointercancel', cancel, { capture: true, passive: true });
  return () => {
    doc.removeEventListener('pointerdown', onDown, { capture: true });
    doc.removeEventListener('pointermove', onMove, { capture: true });
    doc.removeEventListener('pointerup', onUp, { capture: true });
    doc.removeEventListener('pointercancel', cancel, { capture: true });
  };
}
