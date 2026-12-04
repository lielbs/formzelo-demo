/**
 * iOS navigation bar for phones and tablets (the sidebar takes over from 1024px).
 *
 * - A back button names the screen it returns to ("› בקשות"); an installed app has no browser back.
 * - The page's own <h1> is the large title. Once it scrolls under the bar, its text appears small
 *   in the middle of the bar and the bar gets its glass, exactly like a UINavigationBar.
 * - Screens can rename the way back or guard it (unsaved changes) with useNavBack().
 */
import { ChevronRight } from 'lucide-react';
import { createContext, useContext, useEffect, useRef, useState, type RefObject } from 'react';
import { useNavigate } from 'react-router-dom';

export interface NavBack { to: string; label: string; onBack?: () => void }

/** Where "back" goes from each nested screen; root screens (tabs, "more" pages) have none. */
export function parentOf(path: string): NavBack | null {
  const p = path.replace(/\/+$/, '');
  let m: RegExpExecArray | null;
  if (/^\/app\/workflows\/.+/.test(p)) return { to: '/app/workflows', label: 'טפסים' };
  if (/^\/app\/requests\/.+/.test(p)) return { to: '/app/requests', label: 'בקשות' };
  if ((m = /^\/app\/tables\/([^/]+)\/.+/.exec(p))) return { to: `/app/tables/${m[1]}`, label: 'המקום' };
  if (/^\/app\/tables\/[^/]+$/.test(p)) return { to: '/app/tables', label: 'שולחנות' };
  return null;
}

const depthOf = (path: string): number => {
  const parent = parentOf(path);
  return parent ? 1 + depthOf(parent.to) : 0;
};

export type RouteDirection = 'push' | 'pop' | 'tab';

/** Deeper screen slides in (push), shallower slides back (pop), siblings and tabs just swap. */
export function routeDirection(from: string, to: string): RouteDirection {
  const a = depthOf(from);
  const b = depthOf(to);
  return b > a ? 'push' : b < a ? 'pop' : 'tab';
}

type Override = Partial<NavBack> | null;
const NavBackContext = createContext<(o: Override) => void>(() => undefined);
export const NavBackProvider = NavBackContext.Provider;

/** The trailing end of the bar, where an editor puts its main action (e.g. "פרסום") through a portal. */
const NavSlotContext = createContext<HTMLElement | null>(null);
export const NavSlotProvider = NavSlotContext.Provider;
export const useNavSlot = () => useContext(NavSlotContext);

/** Lets a screen name its way back (e.g. the venue's name) or run its own leave guard. */
export function useNavBack(override: Override) {
  const set = useContext(NavBackContext);
  const onBack = useRef(override?.onBack);
  onBack.current = override?.onBack;
  const on = !!override;
  const to = override?.to;
  const label = override?.label;
  const guarded = !!override?.onBack;
  useEffect(() => {
    if (!on) return;
    const next: Partial<NavBack> = {};
    if (to) next.to = to;
    if (label) next.label = label;
    // A stable wrapper: the latest guard runs, and a new closure each render does not re-register.
    if (guarded) next.onBack = () => onBack.current?.();
    set(next);
    return () => set(null);
  }, [set, on, to, label, guarded]);
}

/** Follows the page's <h1>: its text, and whether it has scrolled under the bar. */
export function useLargeTitle(main: RefObject<HTMLElement>, routeKey: string) {
  const [state, setState] = useState({ title: '', collapsed: false });
  useEffect(() => {
    const root = main.current;
    if (!root) return;
    let h1: HTMLElement | null = null;
    let inline = false;
    let frame = 0;
    const text = () => (h1?.textContent ?? '').replace(/\s+/g, ' ').trim();
    // The title counts as gone once it is fully under the room the bar takes: the status bar plus
    // its row, or only the status bar on a root screen, whose row takes no room (index.css). That
    // room changes with the screen (a back button, actions in the bar), so it is measured each time.
    const check = () => {
      frame = 0;
      if (!h1 || inline) return;
      const bar = document.querySelector<HTMLElement>('.fz-navbar');
      const room = bar ? bar.getBoundingClientRect().bottom + (parseFloat(getComputedStyle(bar).marginBottom) || 0) : 56;
      const collapsed = h1.getBoundingClientRect().bottom <= room;
      setState((s) => (s.collapsed === collapsed ? s : { ...s, collapsed }));
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(check); };
    const watch = () => {
      const next = root.querySelector<HTMLElement>('h1');
      if (next !== h1) {
        h1 = next;
        // An editor keeps its title in the bar from the start (inline title, no large title).
        inline = !!h1?.hasAttribute('data-nav-inline');
        setState({ title: text(), collapsed: !h1 || inline });
      } else {
        const t = text();
        setState((s) => (s.title === t ? s : { ...s, title: t }));
      }
      schedule();
    };
    watch();
    const mo = new MutationObserver(watch);
    mo.observe(root, { childList: true, subtree: true, characterData: true });
    const bar = document.querySelector('.fz-navbar');
    const barMo = new MutationObserver(schedule);
    if (bar) barMo.observe(bar, { childList: true, subtree: true });
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    return () => {
      mo.disconnect(); barMo.disconnect();
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [main, routeKey]);
  return state;
}

export function NavBar({ back, title, collapsed, slotRef }: { back: NavBack | null; title: string; collapsed: boolean; slotRef?: (el: HTMLElement | null) => void }) {
  const navigate = useNavigate();
  return (
    <header className="fz-topbar fz-navbar sticky top-0 z-20 lg:hidden" data-collapsed={collapsed ? '' : undefined} data-root={back ? undefined : ''}>
      <div className="relative flex h-[52px] items-center px-1.5">
        {back && (
          <button
            type="button"
            onClick={() => (back.onBack ? back.onBack() : navigate(back.to))}
            aria-label={`חזרה: ${back.label}`}
            className="fz-navback relative z-10 flex min-h-[44px] max-w-[38%] items-center rounded-lg pe-2 text-[17px]"
          >
            <ChevronRight className="h-7 w-7 shrink-0" strokeWidth={2.3} aria-hidden />
            <span className="truncate">{back.label}</span>
          </button>
        )}
        <p className="fz-navtitle pointer-events-none absolute inset-x-[28%] truncate text-center text-[17px] font-semibold text-ink" aria-hidden>
          {title}
        </p>
        <div ref={slotRef} className="fz-navslot relative z-10 ms-auto flex shrink-0 items-center gap-1 pe-1 empty:hidden" />
      </div>
    </header>
  );
}
