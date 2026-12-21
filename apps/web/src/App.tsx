/* eslint-disable i18next/no-literal-string -- prop values, ids and routes only; every visible string goes through t() */
import { lazy, Suspense } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { BoardPage } from './screens/v2/board/Page.js';
import { DeskMinePage, DeskRoute, DeskTeamPage } from './screens/v2/desk/Page.js';
import { DeskFixPage } from './screens/v2/desk/FixFinder.js';
import { AddBreakdownPage } from './screens/v2/breakdown-add/Page.js';
import { EditBreakdownPage } from './screens/v2/breakdown-edit/Page.js';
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
import { DeskSettingsView } from './screens/v2/desk-settings/View.js';
import {
  ActionCenterRoute,
  AnalyticsFace,
  DashboardsRoute,
  DataChecklistPage,
  MachinePageRoute,
  TodayDrillRoute,
} from './screens/v2/analytics-routes.js';
import { ViewAsBar } from './screens/v2/settings-access/ViewAsBar.js';
import { PLANT_PAGES } from './screens/v2/settings/pages.js';
import { PlannerRoute } from './screens/v2/planner/View.js';
import { WorkFlowRoute } from './screens/v2/work-flow/View.js';
import { ParkRoute } from './screens/v2/park/View.js';
import { PmDatesRoute } from './screens/v2/pm-dates/View.js';
import { ChatRoute } from './screens/v2/chat/View.js';
import { SettingsView } from './screens/v2/settings/View.js';
import { SparesRoute } from './screens/v2/spares/View.js';
import { UpdateBanner } from './ui/v2/update-banner.js';
import { AlertLanding, RaiseView } from './screens/v2/emergency/RaiseView.js';
import { EmergencyWatch } from './screens/v2/emergency/Watch.js';
import { EmergencyRoute } from './screens/v2/emergency/LogView.js';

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

export function App() {
  const location = useLocation();
  const kiosk = location.pathname === '/desk/board' && location.search.includes('kiosk=1');
  return (
    <>
      <UpdateBanner auto={kiosk} />
      <ViewAsBar />
      <EmergencyWatch />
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
        <Route path="/desk/team" element={<DeskTeamPage />} />
        <Route path="/desk/board" element={<BoardPage />} />
        <Route path="/desk/fix" element={<DeskFixPage />} />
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
        <Route path="/analytics/machines/:id" element={<MachinePageRoute />} />
        <Route path="/analytics/planner" element={<PlannerRoute />} />
        <Route path="/spares" element={<SparesRoute />} />
        <Route path="/analytics/work-flow" element={<WorkFlowRoute />} />
        <Route path="/analytics/park" element={<ParkRoute />} />
        <Route path="/analytics/breakdowns/new" element={<AddBreakdownPage />} />
        <Route path="/analytics/pm-dates" element={<PmDatesRoute />} />
        <Route path="/chat" element={<ChatRoute />} />
        <Route path="/emergency" element={<RaiseView />} />
        <Route path="/emergency/alert" element={<AlertLanding />} />
        <Route path="/analytics/emergencies/:id?" element={<EmergencyRoute />} />
        <Route path="/analytics/:group" element={<AnalyticsFace />} />
        <Route path="/desk/:id/edit" element={<EditBreakdownPage />} />
        <Route path="/desk/:id?" element={<DeskRoute />} />
        <Route path="/gallery" element={<GalleryRoute />} />
        <Route path="*" element={<Navigate to="/floor" replace />} />
      </Routes>
    </>
  );
}
