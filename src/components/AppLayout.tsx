import { BarChart3, Building2, Check, ChevronDown, Inbox, LayoutDashboard, MoreHorizontal, Palette, Plus, Settings, UtensilsCrossed, Workflow, X } from 'lucide-react';
import { Suspense, useEffect, useRef, useState } from 'react';
import { Navigate, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAccess, type Access } from '../production/access';
import { useRepo, useRepoQuery } from '../data/store';
import { PENDING_STATUSES } from '../engine/transitions';
import { Logo } from './Brand';
import { GlassDock, type DockItem } from './GlassDock';
import { ButtonLink, cx, ErrorState, IconTile, PageLoader, Spinner, type Hue } from './ui';
import { useToast } from './Toast';
import { runtimeConfiguration } from '../production/runtime';
import { ThemeButton, useStaffSurface, useStaffTheme } from '../tables/theme';
import { NavBackProvider, NavBar, NavSlotProvider, parentOf, routeDirection, useLargeTitle, type NavBack, type RouteDirection } from './NavBar';
import { PullToRefresh } from './PullToRefresh';
import { InstallCard } from './InstallCard';
import { refreshAll } from '../lib/refresh';

/** Which sections each access level sees (the server refuses the rest anyway). */
const TABLES_ONLY = ['/app/tables', '/app/settings'];
const allowed = (to: string, access: Access) => (access === 'tables' ? TABLES_ONLY.includes(to) : access === 'formangle' ? to !== '/app/tables' : true);

type NavEntry = { to: string; label: string; icon: typeof Settings; end?: boolean; badge?: boolean; hue: Hue };
const NAV: NavEntry[] = [
  { to: '/app', label: 'לוח בקרה', icon: LayoutDashboard, end: true, hue: 'orange' },
  { to: '/app/workflows', label: 'טפסים ותהליכים', icon: Workflow, hue: 'purple' },
  { to: '/app/requests', label: 'בקשות', icon: Inbox, badge: true, hue: 'blue' },
  // Formangle Tables needs the real server, so it is not offered in the local demo.
  ...(runtimeConfiguration.mode === 'production' ? [{ to: '/app/tables', label: 'שולחנות', icon: UtensilsCrossed, hue: 'teal' as const }] : []),
  { to: '/app/brand', label: 'ערכת מותג', icon: Palette, hue: 'pink' },
  { to: '/app/analytics', label: 'אנליטיקה', icon: BarChart3, hue: 'indigo' },
  { to: '/app/settings', label: 'הגדרות', icon: Settings, hue: 'gray' },
];

function WorkspaceSwitcher({ compact }: { compact?: boolean }) {
  const { orgs, activeOrg, switchOrg } = useRepo();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const toast = useToast();

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);

  if (!activeOrg) return null;
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className="fz-side-chip flex w-full items-center gap-2.5 rounded-xl p-2 text-start transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange"
      >
        {/* The name comes from the text itself (WCAG 2.5.3: what is read includes what is shown). */}
        <span className="sr-only">סביבת עבודה: </span>
        {compact && <span className="sr-only">{activeOrg.name}</span>}
        <span aria-hidden className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-sm font-semibold" style={{ background: activeOrg.brand.primaryColor }}>
          {activeOrg.name.slice(0, 1)}
        </span>
        {!compact && (
          <>
            <span className="min-w-0 flex-1">
              <span className="line-clamp-2 break-words text-sm font-semibold leading-tight">{activeOrg.name}</span>
              <span className="fz-side-sub block truncate text-xs">{[activeOrg.industry, activeOrg.isDemo ? 'דמו' : ''].filter(Boolean).join(' · ') || 'סביבת העבודה שלכם'}</span>
            </span>
            <ChevronDown className="fz-side-sub h-4 w-4" aria-hidden />
          </>
        )}
        <span className="sr-only">. החלפה</span>
      </button>
      {open && (
        <ul role="listbox" aria-label="סביבות עבודה" className="absolute inset-x-0 top-full z-30 mt-2 min-w-[240px] overflow-hidden rounded-xl border border-cloud-200 bg-white p-1 shadow-lift">
          {orgs.map((o) => (
            <li key={o.id} role="option" aria-selected={o.id === activeOrg.id}>
              <button
                type="button"
                data-fz-leave
                className="flex w-full items-center gap-2.5 rounded-lg p-2 text-start hover:bg-cloud focus-visible:bg-cloud focus-visible:outline-none"
                onClick={async () => {
                  setOpen(false);
                  if (o.id === activeOrg.id) return;
                  await switchOrg(o.id);
                  toast(`עברתם ל-${o.name}`, 'info');
                  navigate('/app');
                }}
              >
                <span className="flex h-7 w-7 items-center justify-center rounded-md text-xs font-semibold text-white" style={{ background: o.brand.primaryColor }}>
                  {o.name.slice(0, 1)}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="line-clamp-2 break-words text-sm font-medium leading-snug text-ink">{o.name}</span>
                  <span className="block text-xs text-ink-muted">{o.industry}</span>
                </span>
                {o.id === activeOrg.id && <Check className="h-4 w-4 text-teal" aria-hidden />}
              </button>
            </li>
          ))}
          {runtimeConfiguration.mode === 'demo' && (
            <li className="mt-1 border-t border-cloud-200 pt-1">
              <button type="button" data-fz-leave onClick={() => navigate('/demo')} className="flex w-full items-center gap-2 rounded-lg p-2 text-sm text-ink-muted hover:bg-cloud">
                <Building2 className="h-4 w-4" aria-hidden /> כל סביבות הדמו
              </button>
            </li>
          )}
        </ul>
      )}
    </div>
  );
}

/**
 * Phone and tablet tab bar: the daily destinations in a glass dock (tap or drag along it), the
 * new-workflow action beside it and everything else under "עוד" (the full menu). Hidden from
 * 1024 px, where the sidebar takes over.
 */
function TabBar({ pending, onMore, moreOpen, access }: { pending: number; onMore: () => void; moreOpen: boolean; access: Access }) {
  const location = useLocation();
  const navigate = useNavigate();
  const path = location.pathname.replace(/\/+$/, '') || '/';
  // Tables (restaurants) gets its own place where the real server runs; everything else is under "עוד".
  const tables = runtimeConfiguration.mode === 'production' && access !== 'formangle';
  const inMore = ['/app/brand', '/app/analytics', '/app/settings', ...(tables ? [] : ['/app/tables'])].some((p) => path.startsWith(p));
  const items: DockItem[] = access === 'tables' ? [
    { key: 'tables', label: 'שולחנות', icon: UtensilsCrossed, to: '/app/tables' },
    { key: 'more', label: 'החשבון', icon: Settings, to: '/app/settings' },
  ] : [
    { key: 'home', label: 'בית', icon: LayoutDashboard, to: '/app' },
    { key: 'requests', label: 'בקשות', icon: Inbox, to: '/app/requests', badge: pending, badgeLabel: `${pending} ממתינות` },
    { key: 'workflows', label: 'טפסים', icon: Workflow, to: '/app/workflows' },
    ...(tables ? [{ key: 'tables', label: 'שולחנות', icon: UtensilsCrossed, to: '/app/tables' }] : []),
    { key: 'more', label: 'עוד', icon: MoreHorizontal, onSelect: onMore, ariaLabel: 'עוד — התפריט המלא', expanded: moreOpen },
  ];
  // Inside a venue the + adds to tonight's shift (a phone booking, walk-ins or the waitlist), not a new
  // workflow (UX audit A1.2).
  const venueMatch = tables ? /^\/app\/tables\/([0-9a-f-]{36})/.exec(path) : null;
  const venueAdd = venueMatch ? `/app/tables/${venueMatch[1]}/live?add=1` : null;
  const at = (key: string) => items.findIndex((it) => it.key === key);
  const active = access === 'tables' ? (path.startsWith('/app/settings') ? at('more') : at('tables'))
    : moreOpen || inMore ? at('more')
    : path === '/app' ? at('home')
    : path.startsWith('/app/requests') ? at('requests')
    : path.startsWith('/app/tables') ? at('tables')
    : path.startsWith('/app/workflows') && path !== '/app/workflows/new' ? at('workflows') : -1;
  return (
    <GlassDock label="ניווט מהיר" mode="nav" hideFrom="lg" items={items} active={active}
      onChoose={(i) => { const it = items[i]!; if (it.to) navigate(it.to); else it.onSelect?.(); }}
      action={venueAdd ? { label: 'הוספה למשמרת', icon: Plus, to: venueAdd } : access === 'tables' ? undefined : { label: 'טופס חדש', icon: Plus, to: '/app/workflows/new' }} />
  );
}

function Sidebar({ onNavigate, pending, access = 'all', drawer }: { onNavigate?: () => void; pending: number; access?: Access; drawer?: boolean }) {
  return (
    // As a drawer on a phone it reaches the screen's edges: its content starts below the status bar.
    <div className={cx('fz-sidebar flex h-full flex-col gap-6 px-4', drawer ? 'overflow-y-auto pb-[calc(var(--fz-safe-bottom)+1.25rem)] pt-[calc(var(--fz-safe-top)+1.25rem)]' : 'py-5')}>
      <div className="px-1">
        <Logo stacked to="/" />
      </div>
      <WorkspaceSwitcher />
      <ButtonLink to="/app/workflows/new" icon={Plus} onClick={onNavigate} className="w-full">
        טופס חדש
      </ButtonLink>
      <nav aria-label="ניווט ראשי" className="flex flex-col gap-0.5">
        {NAV.filter((n) => allowed(n.to, access)).map(({ to, label, icon, end, badge, hue }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            onClick={onNavigate}
            className={({ isActive }) =>
              cx(
                'fz-side-link flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange',
                isActive && 'is-active',
              )
            }
          >
            <IconTile icon={icon} hue={hue} size="sm" />
            <span className="flex-1">{label}</span>
            {badge && pending > 0 && (
              <span className="rounded-full bg-orange-700 px-2 py-0.5 text-[11px] font-semibold text-white">
                {pending}<span className="sr-only"> ממתינות</span>
              </span>
            )}
          </NavLink>
        ))}
      </nav>
      <div className="mt-auto grid gap-3">
        {runtimeConfiguration.mode === 'demo' && <p className="px-1 text-xs leading-relaxed text-ink-soft">דמו מקומי — הנתונים נשמרים בדפדפן הזה בלבד.</p>}
        <ThemeButton className="fz-side-theme w-full justify-start" />
      </div>
    </div>
  );
}

export function AppLayout() {
  useStaffTheme();
  useStaffSurface();
  const { ready, bootError, activeOrg } = useRepo();
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();
  const runs = useRepoQuery((r) => (activeOrg ? r.listRuns(activeOrg.id) : Promise.resolve([])), [activeOrg?.id]);
  const pending = runs.data?.filter((r) => PENDING_STATUSES.includes(r.status)).length ?? 0;
  const access = useAccess(activeOrg?.id);
  const mainRef = useRef<HTMLElement>(null);
  const large = useLargeTitle(mainRef, `${location.pathname}|${ready}`);
  const [backOverride, setBackOverride] = useState<Partial<NavBack> | null>(null);
  const [navSlot, setNavSlot] = useState<HTMLElement | null>(null);
  // Screen motion follows the iOS stack: deeper slides in, back slides out, tabs swap in place.
  const [route, setRoute] = useState({ path: location.pathname, dir: 'tab' as RouteDirection });
  if (route.path !== location.pathname) setRoute({ path: location.pathname, dir: routeDirection(route.path, location.pathname) });

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  // The keyboard covers the bottom of the screen: the tab bar steps aside while a field is focused.
  useEffect(() => {
    const root = document.documentElement;
    const typing = (el: Element | null) => !!el?.matches?.('textarea, select, [contenteditable="true"], input:not([type="checkbox"], [type="radio"], [type="range"], [type="button"], [type="submit"], [type="color"], [type="file"])');
    const onIn = (e: FocusEvent) => root.classList.toggle('fz-kb', typing(e.target as Element));
    const onOut = () => window.setTimeout(() => { if (!typing(document.activeElement)) root.classList.remove('fz-kb'); }, 60);
    document.addEventListener('focusin', onIn);
    document.addEventListener('focusout', onOut);
    return () => { document.removeEventListener('focusin', onIn); document.removeEventListener('focusout', onOut); root.classList.remove('fz-kb'); };
  }, []);

  if (bootError) return <div className="p-6"><ErrorState error={bootError} /></div>;
  if (!ready) return <PageLoader label="טוען סביבת עבודה…" />;
  if (!activeOrg) return <div className="p-6"><ErrorState error={runtimeConfiguration.mode === 'production' ? 'לא נמצאה סביבת עבודה פעילה. פנו ל-RockStack להשלמת ההקמה.' : 'לא נמצאה סביבת דמו.'} /></div>;

  // Tables-only staff land on Tables; Formangle-only staff never see Tables screens.
  const path = location.pathname.replace(/\/+$/, '');
  if (access === 'tables' && !TABLES_ONLY.some((p) => path.startsWith(p))) return <Navigate to="/app/tables" replace />;
  if (access === 'formangle' && path.startsWith('/app/tables')) return <Navigate to="/app" replace />;
  const parent = parentOf(path);
  const back = parent && { ...parent, ...backOverride };
  // Lists and overviews refresh by pulling; editors never (a pull must not throw away typing).
  const pullable = !/^\/app\/(workflows\/.+|brand|settings|tables\/[^/]+\/(setup|menus|design))/.test(path);
  // The form studio is a full-screen editor on phones and tablets: no tab bar under it.
  const fullScreen = /^\/app\/workflows\/(?!new$)[^/]+$/.test(path);

  return (
    <div className="fz-app min-h-screen lg:ps-64" data-full={fullScreen ? '' : undefined}>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:start-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-white focus:px-4 focus:py-2">
        דילוג לתוכן
      </a>
      <aside className="fixed inset-y-0 start-0 z-30 hidden w-64 lg:block" aria-label="סרגל צד">
        <Sidebar pending={pending} access={access} />
      </aside>

      {/* iOS navigation bar on phones and tablets; the logo and the business name live under "עוד". */}
      <NavBar back={back} title={large.title} collapsed={large.collapsed} slotRef={setNavSlot} />
      <PullToRefresh enabled={pullable} onRefresh={refreshAll} />

      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="תפריט">
          <button className="absolute inset-0 bg-midnight/50" aria-label="סגירת תפריט" onClick={() => setMobileOpen(false)} />
          <div className="absolute inset-y-0 start-0 w-72 max-w-[85vw] animate-fade-up">
            <Sidebar pending={pending} access={access} drawer onNavigate={() => setMobileOpen(false)} />
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label="סגירת תפריט"
              className="absolute end-3 top-[calc(var(--fz-safe-top)+0.5rem)] flex h-11 w-11 items-center justify-center rounded-lg text-ink-muted hover:bg-ink/[0.06]"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>
      )}

      <main id="main" ref={mainRef} className="fz-app-main mx-auto w-full max-w-6xl px-4 pb-[calc(var(--fz-tabbar,0px)+1.5rem)] pt-2 sm:px-6 sm:pt-6 lg:px-10 lg:py-10">
        <Suspense fallback={<Spinner />}>
          {/* Each screen eases in when you move between sections (skipped for reduced motion). */}
          <div key={location.pathname} className="fz-route" data-dir={route.dir}>
            <NavBackProvider value={setBackOverride}>
              <NavSlotProvider value={navSlot}>
                {(path === '/app' || path === '/app/tables') && <InstallCard />}
                <Outlet />
              </NavSlotProvider>
            </NavBackProvider>
          </div>
        </Suspense>
      </main>
      {!fullScreen && <TabBar pending={pending} moreOpen={mobileOpen} onMore={() => setMobileOpen(true)} access={access} />}
    </div>
  );
}
