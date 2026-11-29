/**
 * How much of the bottom of the screen the on-screen keyboard covers, as --fz-kb-inset on <html>.
 * iPhone keeps the layout viewport full height while the keyboard is up, so a bar pinned to the
 * bottom would sit behind the keyboard; bars add this inset to stay just above it.
 */
import { useEffect } from 'react';

export function useKeyboardInset(enabled = true) {
  useEffect(() => {
    const vv = typeof window !== 'undefined' ? window.visualViewport : null;
    if (!enabled || !vv) return;
    const root = document.documentElement;
    let frame = 0;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const inset = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
        // Small differences are toolbars, not a keyboard.
        root.style.setProperty('--fz-kb-inset', `${inset > 80 ? inset : 0}px`);
      });
    };
    update();
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    return () => {
      cancelAnimationFrame(frame);
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
      root.style.removeProperty('--fz-kb-inset');
    };
  }, [enabled]);
}
