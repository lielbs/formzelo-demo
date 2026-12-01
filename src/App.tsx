import { runtimeConfiguration } from './production/runtime';
import { lazy, Suspense, useEffect, type ComponentType } from 'react';
import { Route, Routes, useLocation, Navigate } from 'react-router-dom';
import { ProductionRouteBoundary } from './auth/ProductionRouteBoundary';
import { PageLoader } from './components/ui';
import { applyRouteMeta, pageTitle } from './lib/meta';
import { NATIVE_BUILD } from './lib/native';
import { NativePush } from './components/NativePush';
import { NotFound } from './pages/NotFound';
import { TablesRoot } from './tables/theme';

// Every screen is its own chunk. The customer form (with its design themes and fonts, the heaviest
// CSS) loads only on form links, so the app, Tables and booking pages start lighter.
// Each screen's loader is remembered so it can be fetched ahead of time (see Preload below).
const loaders = new Map<string, () => Promise<unknown>>();
const named = <K extends string>(loader: () => Promise<Record<K, ComponentType>>, name: K) => {
  loaders.set(name, loader);
  return lazy(() => loader().then((m) => ({ default: m[name] })));
};
const STAFF = ['Dashboard', 'WorkflowList', 'WorkflowNew', 'WorkflowEditor', 'Requests', 'RequestDetail', 'Analytics', 'Settings', 'BrandKitPage',
  'TablesHome', 'VenueOverview', 'VenueSetup', 'MenusPage', 'ReportsPage', 'HostShift', 'PublicPagesStudio'];
const GUEST = ['BookingPage', 'MenuPage', 'ManagePage', 'WaitlistJoinPage'];

/**
 * After the first screen is up, quietly download the code of the screens people go to next, so a
 * tap on the tab bar or a link never waits for the network. Skipped on data-saver connections.
 */
function Preload() {
  const { pathname } = useLocation();
  // The live shift is a focused, busy screen: nothing competes with the host's taps there.
  const area = pathname.endsWith('/live') ? null : pathname.startsWith('/app') ? 'staff' : pathname.startsWith('/t/') ? 'guest' : null;
  useEffect(() => {
    if (!area) return;
    const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    if (conn?.saveData) return;
    const names = area === 'staff' ? STAFF : GUEST;
    const w = window as Window & typeof globalThis;
    // One screen at a time, each only when the browser is idle, starting a few seconds after load.
    let i = 0;
    let idleId = 0;
    const next = () => {
      const name = names[i++];
      if (!name) return;
      idleId = typeof w.requestIdleCallback === 'function' ? w.requestIdleCallback(() => { void loaders.get(name)?.().catch(() => undefined); next(); }, { timeout: 4000 }) : w.setTimeout(() => { void loaders.get(name)?.().catch(() => undefined); next(); }, 400);
    };
    const start = w.setTimeout(next, 2500);
    return () => { w.clearTimeout(start); if (typeof w.cancelIdleCallback === 'function') w.cancelIdleCallback(idleId); else w.clearTimeout(idleId); i = names.length; };
  }, [area]);
  return null;
}

const AppLayout = named(() => import('./components/AppLayout'), 'AppLayout');
const PublicFlow = named(() => import('./pages/PublicFlow'), 'PublicFlow');
const Track = named(() => import('./pages/Track'), 'Track');
const Landing = named(() => import('./pages/Landing'), 'Landing');
const Demo = named(() => import('./pages/Demo'), 'Demo');
const Pricing = named(() => import('./pages/Pricing'), 'Pricing');
const Themes = named(() => import('./pages/Themes'), 'Themes');
const Tour = named(() => import('./pages/Tour'), 'Tour');
const Privacy = named(() => import('./pages/Privacy'), 'Privacy');
const Dashboard = named(() => import('./pages/app/Dashboard'), 'Dashboard');
const WorkflowList = named(() => import('./pages/app/WorkflowList'), 'WorkflowList');
const WorkflowNew = named(() => import('./pages/app/WorkflowNew'), 'WorkflowNew');
const WorkflowEditor = named(() => import('./pages/app/WorkflowEditor'), 'WorkflowEditor');
const Requests = named(() => import('./pages/app/Requests'), 'Requests');
const RequestDetail = named(() => import('./pages/app/RequestDetail'), 'RequestDetail');
const Analytics = named(() => import('./pages/app/Analytics'), 'Analytics');
const Settings = named(() => import('./pages/app/Settings'), 'Settings');
const BrandKitPage = named(() => import('./pages/app/BrandKit'), 'BrandKitPage');
const InviteAccept = named(() => import('./pages/InviteAccept'), 'InviteAccept');
const Operator = named(() => import('./pages/Operator'), 'Operator');
const ResetPassword = named(() => import('./pages/ResetPassword'), 'ResetPassword');
// Formangle Tables: owner, host and guest bundles are separate chunks.
const TablesHome = named(() => import('./tables/owner/TablesHome'), 'TablesHome');
const VenueOverview = named(() => import('./tables/owner/VenueOverview'), 'VenueOverview');
const VenueSetup = named(() => import('./tables/owner/VenueSetup'), 'VenueSetup');
const MenusPage = named(() => import('./tables/owner/MenusPage'), 'MenusPage');
const ReportsPage = named(() => import('./tables/owner/ReportsPage'), 'ReportsPage');
const HostShift = named(() => import('./tables/host/HostShift'), 'HostShift');
const BookingPage = named(() => import('./tables/public/BookingPage'), 'BookingPage');
const ManagePage = named(() => import('./tables/public/ManagePage'), 'ManagePage');
const WaitlistJoinPage = named(() => import('./tables/public/WaitlistPages'), 'WaitlistJoinPage');
const WaitlistStatusPage = named(() => import('./tables/public/WaitlistPages'), 'WaitlistStatusPage');
const MenuPage = named(() => import('./tables/public/MenuPage'), 'MenuPage');
const PagePreview = named(() => import('./tables/public/PagePreview'), 'PagePreview');
const PublicPagesStudio = named(() => import('./tables/owner/PublicPagesStudio'), 'PublicPagesStudio');

/** Tables needs the real server: in the local demo these routes show the not-found page instead of simulating. */
const live = (el: JSX.Element, owner = false) => (runtimeConfiguration.mode === 'production' ? <TablesRoot owner={owner}>{el}</TablesRoot> : <NotFound />);

/**
 * The iOS app is the business tool only: no marketing, pricing or demo pages (App Review 3.1.1),
 * and no operator console (that stays on the web). Those addresses land on the app's home.
 */
const web = (el: JSX.Element) => (NATIVE_BUILD ? <Navigate to="/app" replace /> : el);

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
    const title = pageTitle(pathname);
    if (title) document.title = title;
    applyRouteMeta(pathname);
  }, [pathname]);
  return null;
}

export function App() {
  return (
    <>
      <ScrollToTop />
      <NativePush />
      <Preload />
      <Suspense fallback={<PageLoader />}>
        <Routes>
          <Route path="/" element={runtimeConfiguration.mode === 'production' ? <Navigate to="/app" replace /> : <Landing />} />
          <Route path="/demo" element={web(<Demo />)} />
          <Route path="/pricing" element={web(<Pricing />)} />
          <Route path="/themes" element={web(<Themes />)} />
          <Route path="/tour" element={web(<Tour />)} />
          <Route path="/privacy" element={<Privacy />} />
          <Route path="/invite" element={<InviteAccept />} />
          <Route path="/operator" element={web(<Operator />)} />
          <Route path="/reset" element={<ResetPassword />} />
          <Route path="/f/:slug" element={<PublicFlow />} />
          <Route path="/track" element={<Track />} />
          <Route path="/t/r" element={live(<ManagePage />)} />
          <Route path="/t/w" element={live(<WaitlistStatusPage />)} />
          <Route path="/t/:slug" element={live(<BookingPage />)} />
          <Route path="/t/:slug/menu" element={live(<MenuPage />)} />
          <Route path="/t/:slug/waitlist" element={live(<WaitlistJoinPage />)} />
          <Route path="/t-preview" element={live(<PagePreview />)} />
          <Route path="/app/tables/:venueId/live" element={live(<ProductionRouteBoundary><HostShift /></ProductionRouteBoundary>)} />
          <Route path="/app" element={<ProductionRouteBoundary><AppLayout /></ProductionRouteBoundary>}>
            <Route index element={<Dashboard />} />
            <Route path="workflows" element={<WorkflowList />} />
            <Route path="workflows/new" element={<WorkflowNew />} />
            <Route path="workflows/:id" element={<WorkflowEditor />} />
            <Route path="requests" element={<Requests />} />
            <Route path="requests/:id" element={<RequestDetail />} />
            <Route path="analytics" element={<Analytics />} />
            <Route path="settings" element={<Settings />} />
            <Route path="brand" element={<BrandKitPage />} />
            <Route path="tables" element={live(<TablesHome />, true)} />
            <Route path="tables/:venueId" element={live(<VenueOverview />, true)} />
            <Route path="tables/:venueId/setup" element={live(<VenueSetup />, true)} />
            <Route path="tables/:venueId/menus" element={live(<MenusPage />, true)} />
            <Route path="tables/:venueId/design" element={live(<PublicPagesStudio />, true)} />
            <Route path="tables/:venueId/reports" element={live(<ReportsPage />, true)} />
            {/* The former "נתונים" screen is the range tab of the reports now. */}
            <Route path="tables/:venueId/analytics" element={<Navigate to="../reports?kind=range" relative="path" replace />} />
          </Route>
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Suspense>
    </>
  );
}
