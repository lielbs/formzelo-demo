/**
 * Pull to refresh, iOS style, for the app installed on the home screen (Safari in the browser has
 * its own). Pulling down from the top of the page reveals the spinner spoke by spoke; letting go
 * past the threshold reloads the screen's data and holds the spinner until it is back.
 * Off inside dialogs and anything marked data-no-pull; never on desktop or with a mouse.
 */
import { useEffect, useRef, useState } from 'react';
import { haptic, isNative } from '../lib/native';

const THRESHOLD = 72;
const MAX = 120;

/** Installed on the home screen, or the App Store app itself (src/lib/native.ts). */
export function isInstalledApp(): boolean {
  if (typeof window === 'undefined') return false;
  if (isNative()) return true;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return nav.standalone === true || !!window.matchMedia?.('(display-mode: standalone)').matches;
}

export function PullToRefresh({ enabled, onRefresh, barHeight = 52 }: { enabled: boolean; onRefresh: () => Promise<unknown>; barHeight?: number }) {
  const [pull, setPull] = useState(0);
  const [busy, setBusy] = useState(false);
  const refreshRef = useRef(onRefresh);
  refreshRef.current = onRefresh;
  const on = enabled && isInstalledApp();

  useEffect(() => {
    if (!on || busy) return;
    let startY: number | null = null;
    let current = 0;
    const down = (e: TouchEvent) => {
      if (window.scrollY > 0 || e.touches.length !== 1) return;
      if ((e.target as Element | null)?.closest?.('[role="dialog"], [data-no-pull], input, textarea, select')) return;
      startY = e.touches[0]!.clientY;
    };
    const move = (e: TouchEvent) => {
      if (startY === null) return;
      const dy = e.touches[0]!.clientY - startY;
      current = dy > 0 && window.scrollY <= 0 ? Math.min(MAX, dy * 0.5) : 0;
      setPull(current);
    };
    const up = () => {
      if (startY === null) return;
      startY = null;
      if (current >= THRESHOLD) {
        haptic('medium');
        setBusy(true);
        setPull(THRESHOLD * 0.75);
        const minimum = new Promise((r) => setTimeout(r, 650));
        void Promise.allSettled([refreshRef.current(), minimum]).then(() => { setBusy(false); setPull(0); });
      } else setPull(0);
      current = 0;
    };
    window.addEventListener('touchstart', down, { passive: true });
    window.addEventListener('touchmove', move, { passive: true });
    window.addEventListener('touchend', up);
    window.addEventListener('touchcancel', up);
    return () => {
      window.removeEventListener('touchstart', down);
      window.removeEventListener('touchmove', move);
      window.removeEventListener('touchend', up);
      window.removeEventListener('touchcancel', up);
    };
  }, [on, busy]);

  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty('--fz-pull', `${pull}px`);
    root.classList.toggle('fz-pulling', pull > 0);
    root.classList.toggle('fz-pull-ptr', on);
    return () => { root.classList.remove('fz-pulling', 'fz-pull-ptr'); root.style.removeProperty('--fz-pull'); };
  }, [pull, on]);

  if (!on || (pull === 0 && !busy)) return <span className="sr-only" role="status" aria-live="polite">{busy ? 'מרענן…' : ''}</span>;
  const shown = Math.min(1, pull / THRESHOLD);
  const spokes = Math.max(1, Math.round(shown * 8));
  return (
    <div className="fz-ptr" style={{ opacity: Math.max(0.25, shown), ['--fz-ptr-bar' as string]: `${barHeight}px` }} role="status" aria-live="polite">
      <svg viewBox="0 0 32 32" width="28" height="28" className={busy ? 'fz-ptr-spin' : undefined} aria-hidden>
        {Array.from({ length: 8 }, (_, i) => (
          <line key={i} x1="16" y1="4" x2="16" y2="10" strokeWidth="3" strokeLinecap="round" stroke="currentColor"
            transform={`rotate(${i * 45} 16 16)`} opacity={busy ? 0.25 + (i / 8) * 0.75 : i < spokes ? 0.3 + (i / 8) * 0.7 : 0} />
        ))}
      </svg>
      <span className="sr-only">{busy ? 'מרענן…' : 'משכו כדי לרענן'}</span>
    </div>
  );
}
