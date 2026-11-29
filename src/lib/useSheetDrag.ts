/**
 * Drag behaviour of an iOS sheet on phones. The grabber and the title bar follow the finger;
 * letting go far enough down, or with a quick flick, closes the sheet (or drops a large sheet to
 * its medium height first); a drag up on a medium sheet opens it to full height.
 * Mouse and pen are ignored: on desktop the dialog stays a centred window.
 */
import { useRef, type PointerEvent as ReactPointerEvent, type RefObject } from 'react';

const CLOSE_PX = 110;
const FLICK = 0.8; // px per ms

export type Detent = 'medium' | 'large';

export function useSheetDrag(panel: RefObject<HTMLElement>, opts: { onClose: () => void; detent?: Detent; setDetent?: (d: Detent) => void }) {
  const drag = useRef<{ id: number; y: number; t: number; dy: number } | null>(null);
  const optsRef = useRef(opts);
  optsRef.current = opts;

  const onPointerDown = (e: ReactPointerEvent) => {
    if (e.pointerType !== 'touch' || (e.target as Element).closest('button, a, input, select, textarea')) return;
    drag.current = { id: e.pointerId, y: e.clientY, t: performance.now(), dy: 0 };
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    if (panel.current) panel.current.style.transition = 'none';
  };
  const onPointerMove = (e: ReactPointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId || !panel.current) return;
    const raw = e.clientY - d.y;
    // Upward drags resist (rubber band); downward drags follow the finger.
    d.dy = raw < 0 ? raw / 4 : raw;
    panel.current.style.transform = `translateY(${d.dy}px)`;
  };
  const end = (e: ReactPointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    const el = panel.current;
    if (!el) return;
    const v = d.dy / Math.max(1, performance.now() - d.t);
    const { onClose, detent, setDetent } = optsRef.current;
    el.style.transition = 'transform 0.32s cubic-bezier(0.2, 0.9, 0.25, 1), height 0.32s cubic-bezier(0.2, 0.9, 0.25, 1)';
    el.style.transform = '';
    if (d.dy < -24 && detent === 'medium') { setDetent?.('large'); return; }
    if (d.dy > CLOSE_PX || v > FLICK) {
      if (detent === 'large' && setDetent && d.dy < CLOSE_PX * 2.2 && v <= FLICK * 1.6) { setDetent('medium'); return; }
      el.style.transform = 'translateY(100%)';
      window.setTimeout(onClose, 200);
    }
  };
  return { onPointerDown, onPointerMove, onPointerUp: end, onPointerCancel: end };
}
