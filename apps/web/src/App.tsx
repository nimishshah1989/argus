/* eslint-disable i18next/no-literal-string -- prop values, ids and routes only; every visible string goes through t() */
import { lazy, Suspense, useEffect, type ComponentType } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
// The desk, its settings and the plant settings stay in the first download: the desk is a desktop's first screen,
// and these are the pages kept usable offline (read-only Settings, frozen ticket timers).
import { DeskMinePage, DeskRoute, DeskTeamPage } from './screens/v2/desk/Page.js';
import { DeskPmPage } from './screens/v2/desk/pm-tab/Page.js';
import { DeskSettingsView } from './screens/v2/desk-settings/View.js';
import { SettingsView } from './screens/v2/settings/View.js';
import { PasswordView } from './screens/v2/password/View.js';
import { SignInView } from './screens/v2/sign-in/View.js';
import { WhoView } from './screens/v2/who/View.js';
import {
  FloorMinePage,
  FloorOtherPage,
  FloorPmPage,
  FloorReportPage,
  FloorChatPage,
} from './screens/v2/floor/Page.js';
import { ViewAsBar } from './screens/v2/settings-access/ViewAsBar.js';
import { PLANT_PAGES } from './screens/v2/settings/pages.js';
import { UpdateBanner } from './ui/v2/update-banner.js';
import { AlertLanding, RaiseView } from './screens/v2/emergency/RaiseView.js';
import { EmergencyWatch } from './screens/v2/emergency/Watch.js';

/**
 * Every page but the sign-in steps and the floor (a phone's first screen) is its own download, fetched when it is
 * first opened: the first visit no longer downloads and parses the code of every page (about 1.3 MB of script before).
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- React.lazy's own bound: a page with any props
const page = <M extends Record<K, ComponentType<any>>, K extends keyof M & string>(
  load: () => Promise<M>,
  name: K,
) => {
  loaders.push(load);
  return lazy(() => load().then((module) => ({ default: module[name] })));
};
const loaders: (() => Promise<unknown>)[] = [];

/** How long after the load event the other pages start downloading (speed, 21 Dec). */
const PREFETCH_AFTER_MS = 8_000;

/**
 * A while after the document has loaded, the other pages are fetched in the background: a page opened later (or after
 * the signal drops, offline) is then already in this document, as it was when every page came in one download. Not at
 * the load event itself: on a phone that download and its parsing competed with the first page's own data and drawing
 * (phone Lighthouse on a local build, Floor about 70 at the load event, 84-91 with this delay). A page opened sooner is fetched on demand as usual. The timer starts
 * from the load event, so a page whose clock is held (a frozen tab) simply gets them later.
 */
function usePrefetchPages(): void {
  useEffect(() => {
    const fetchAll = () => {
      for (const load of loaders) load().catch(() => undefined);
    };
    // Production only: the service worker precaches every page there, so this costs nothing on a repeat visit. In
    // development each page is hundreds of untransformed modules, which would slow every page opened.
    if (!import.meta.env.PROD) return;
    let timer = 0;
    const later = () => {
      timer = window.setTimeout(fetchAll, PREFETCH_AFTER_MS);
    };
    if (document.readyState === 'complete') later();
    else window.addEventListener('load', later, { once: true });
    return () => {
      window.removeEventListener('load', later);
      window.clearTimeout(timer);
    };
  }, []);
}
const BoardPage = page(() => import('./screens/v2/board/Page.js'), 'BoardPage');
const DeskChatPage = page(() => import('./screens/v2/desk/chat-page.js'), 'DeskChatPage');
const DeskRequestsPage = page(
  () => import('./screens/v2/desk/requests/Page.js'),
  'DeskRequestsPage',
);
const FloorRequestsPage = page(
  () => import('./screens/v2/desk/requests/Page.js'),
  'FloorRequestsPage',
);
const DeskActionsPage = page(() => import('./screens/v2/desk/actions/Page.js'), 'DeskActionsPage');
const DeskFixPage = page(() => import('./screens/v2/desk/FixFinder.js'), 'DeskFixPage');
const ManualPageView = page(() => import('./screens/v2/manual/PageView.js'), 'ManualPageView');
const ManualSettingsPage = page(
  () => import('./screens/v2/manual/SettingsManual.js'),
  'ManualSettingsPage',
);
// Travel claims (ADR 0420)
const TravelMinePage = page(() => import('./screens/v2/travel/pages.js'), 'TravelMinePage');
const TravelTeamPage = page(() => import('./screens/v2/travel/team-pages.js'), 'TravelTeamPage');
const TravelClaimPage = page(() => import('./screens/v2/travel/team-pages.js'), 'TravelClaimPage');
const NewTaskPage = page(() => import('./screens/v2/plant-tasks/NewTaskPage.js'), 'NewTaskPage');
const TasksPage = page(() => import('./screens/v2/plant-tasks/TasksPage.js'), 'TasksPage');
const AddBreakdownPage = page(
  () => import('./screens/v2/breakdown-add/Page.js'),
  'AddBreakdownPage',
);
const LastTenPage = page(() => import('./screens/v2/ticket/LastTenPage.js'), 'LastTenPage');
const EditBreakdownPage = page(
  () => import('./screens/v2/breakdown-edit/Page.js'),
  'EditBreakdownPage',
);
const ActionCenterRoute = page(
  () => import('./screens/v2/analytics-routes.js'),
  'ActionCenterRoute',
);
const AnalyticsFace = page(() => import('./screens/v2/analytics-routes.js'), 'AnalyticsFace');
const DashboardsRoute = page(() => import('./screens/v2/analytics-routes.js'), 'DashboardsRoute');
const DataChecklistPage = page(
  () => import('./screens/v2/analytics-routes.js'),
  'DataChecklistPage',
);
const MachinePageRoute = page(() => import('./screens/v2/analytics-routes.js'), 'MachinePageRoute');
const TodayDrillRoute = page(() => import('./screens/v2/analytics-routes.js'), 'TodayDrillRoute');
const PlannerRoute = page(() => import('./screens/v2/planner/View.js'), 'PlannerRoute');
const WorkFlowRoute = page(() => import('./screens/v2/work-flow/View.js'), 'WorkFlowRoute');
const FloorPhonesRoute = page(
  () => import('./screens/v2/floor-phones/View.js'),
  'FloorPhonesRoute',
);
const GateCodesRoute = page(() => import('./screens/v2/floor-phones/CodesView.js'), 'CodesView');
const ParkRoute = page(() => import('./screens/v2/park/View.js'), 'ParkRoute');
const PmDayRoute = page(() => import('./screens/v2/pm-day/View.js'), 'PmDayRoute');
const PmDatesRoute = page(() => import('./screens/v2/pm-dates/View.js'), 'PmDatesRoute');
const PmAnalysisRoute = page(() => import('./screens/v2/pm-analysis/View.js'), 'PmAnalysisRoute');
const CapacityRoute = page(() => import('./screens/v2/capacity/View.js'), 'CapacityRoute');
const ModelRoute = page(() => import('./screens/v2/capacity/ModelPage.js'), 'ModelRoute');
const ProgramCheckRoute = page(
  () => import('./screens/v2/program-check/Page.js'),
  'ProgramCheckRoute',
);
const ChatRoute = page(() => import('./screens/v2/chat/View.js'), 'ChatRoute');
const SparesRoute = page(() => import('./screens/v2/spares/View.js'), 'SparesRoute');
const EmergencyRoute = page(() => import('./screens/v2/emergency/LogView.js'), 'EmergencyRoute');
const ReportRoute = page(() => import('./screens/v2/report/View.js'), 'ReportRoute');

// Decided at build time: in a production build without VITE_GALLERY=on this is `false`, so the
// bundler drops the gallery (D20).
const Gallery =
  import.meta.env.DEV || import.meta.env.VITE_GALLERY === 'on'
    ? lazy(() => import('./gallery/Gallery.js'))
    : null;

/** The kit gallery in a dev build; a production build has none and says so. */
function GalleryRoute() {
  const { t } = useTranslation();
  return Gallery ? (
    <Suspense fallback={null}>
      <Gallery />
    </Suspense>
  ) : (
    <main className="v2-card v2-pad">
      <h1 className="v2-title">{t('kit.notFound')}</h1>
    </main>
  );
}

/** The pages beside the PM calendar. */
const PM_ROUTES = (
  <>
    <Route path="/analytics/pm-dates" element={<PmDatesRoute />} />
    <Route path="/analytics/pm-day/:day" element={<PmDayRoute />} />
    <Route path="/analytics/pm-analytics" element={<PmAnalysisRoute />} />
  </>
);

const FLOOR_PHONE_ROUTES = (
  <>
    <Route path="/analytics/floor-phones/*" element={<FloorPhonesRoute />} />
    <Route path="/gate-codes" element={<GateCodesRoute />} />
  </>
);

/** The chats: their own page, and inside the Desk's frame (ADR 0347); the Desk's Actions, Plant tasks and travel claims (ADR 0420) pages. */
const CHAT_ROUTES = (
  <>
    <Route path="/chat" element={<ChatRoute />} />
    <Route path="/desk/chat" element={<DeskChatPage />} />
    <Route path="/desk/actions" element={<DeskActionsPage />} />
    <Route path="/desk/requests" element={<DeskRequestsPage />} />
    <Route path="/floor/requests" element={<FloorRequestsPage />} />
    <Route path="/desk/travel" element={<TravelMinePage />} />
    <Route path="/desk/travel/team" element={<TravelTeamPage />} />
    <Route path="/desk/travel/claims/:id" element={<TravelClaimPage />} />
    {/* Plant tasks (ADR 0450): the full list and New task, inside the Desk's frame. */}
    <Route path="/desk/tasks" element={<TasksPage />} />
    <Route path="/desk/tasks/new" element={<NewTaskPage />} />
  </>
);

// Fix Finder, and Ask the manual (ADR 0166): a manual's page, and one manual in Settings.
const MANUAL_ROUTES = (
  <>
    <Route path="/desk/fix" element={<DeskFixPage />} />
    <Route path="/desk/manual/:id/:page" element={<ManualPageView />} />
    <Route path="/settings/manual/:id" element={<ManualSettingsPage />} />
  </>
);

// A machine's page, and the check of a CNC program against that machine (ADR 0491).
const MACHINE_ROUTES = (
  <>
    <Route path="/analytics/machines/:id" element={<MachinePageRoute />} />
    <Route path="/analytics/machines/:id/program" element={<ProgramCheckRoute />} />
  </>
);

export function App() {
  const location = useLocation();
  usePrefetchPages();
  const kiosk = location.pathname === '/desk/board' && location.search.includes('kiosk=1');
  return (
    <>
      <UpdateBanner auto={kiosk} />
      <ViewAsBar />
      <EmergencyWatch />
      <Suspense fallback={null}>
        <Routes>
          <Route path="/login" element={<SignInView />} />
          <Route path="/who" element={<WhoView />} />
          <Route path="/password" element={<PasswordView />} />
          <Route path="/floor" element={<FloorReportPage />} />
          <Route path="/floor/other" element={<FloorOtherPage />} />
          <Route path="/floor/mine" element={<FloorMinePage />} />
          <Route path="/floor/pm" element={<FloorPmPage />} />
          <Route path="/floor/chat" element={<FloorChatPage />} />
          <Route path="/desk/mine" element={<DeskMinePage />} />
          <Route path="/desk/pm" element={<DeskPmPage />} />
          <Route path="/desk/team" element={<DeskTeamPage />} />
          <Route path="/desk/board" element={<BoardPage />} />
          {MANUAL_ROUTES}
          <Route path="/desk/settings" element={<DeskSettingsView />} />
          <Route path="/settings" element={<SettingsView page="home" />} />
          {PLANT_PAGES.map(({ page }) => (
            <Route key={page} path={`/settings/${page}`} element={<SettingsView page={page} />} />
          ))}
          <Route path="/analytics" element={<Navigate to="/analytics/today" replace />} />
          <Route path="/analytics/today/checklist" element={<DataChecklistPage />} />
          <Route path="/analytics/today/action-center" element={<ActionCenterRoute />} />
          <Route path="/analytics/today/dashboards" element={<DashboardsRoute />} />
          <Route path="/analytics/today/drill/:kind" element={<TodayDrillRoute />} />
          {MACHINE_ROUTES}
          <Route path="/analytics/planner" element={<PlannerRoute />} />
          <Route path="/spares" element={<SparesRoute />} />
          <Route path="/analytics/work-flow" element={<WorkFlowRoute />} />
          {FLOOR_PHONE_ROUTES}
          <Route path="/analytics/park" element={<ParkRoute />} />
          <Route path="/analytics/breakdowns/new" element={<AddBreakdownPage />} />
          {PM_ROUTES}
          <Route path="/analytics/capacity" element={<CapacityRoute />} />
          <Route path="/analytics/capacity/models/:key" element={<ModelRoute />} />
          {CHAT_ROUTES}
          <Route path="/report" element={<ReportRoute />} />
          <Route path="/emergency" element={<RaiseView />} />
          <Route path="/emergency/alert" element={<AlertLanding />} />
          <Route path="/analytics/emergencies/:id?" element={<EmergencyRoute />} />
          <Route path="/analytics/:group" element={<AnalyticsFace />} />
          <Route path="/desk/:id/edit" element={<EditBreakdownPage />} />
          <Route path="/desk/:id/last" element={<LastTenPage />} />
          <Route path="/desk/:id?" element={<DeskRoute />} />
          <Route path="/gallery" element={<GalleryRoute />} />
          <Route path="*" element={<Navigate to="/floor" replace />} />
        </Routes>
      </Suspense>
    </>
  );
}
