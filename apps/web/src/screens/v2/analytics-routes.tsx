import { Navigate, useParams, useSearchParams } from 'react-router-dom';
import { ACTION_CENTER_PATH, groupFor } from '../analytics/groups.js';
import { ActionCenterPage } from './action-center/Page.js';
import { DashboardsPage } from './dashboards/Page.js';
import { MachinePage } from './machine/Page.js';
import { LiveFrame } from './live-frame.js';
import { liveScreen } from './live.js';
import { DRILL_KINDS, type DrillKind } from './today-drill/read.js';
import { isTimeKind } from './today-drill/time-read.js';
import { TimeDrillPage } from './today-drill/TimeView.js';
import { TodayDrillPage } from './today-drill/View.js';

/** The data checklist's own route, inside the Today group's shell. */
export function DataChecklistPage() {
  return liveScreen('today', 'data-checklist');
}

/** The Action Center's own route: the v2 screen, with its own frame. */
export function ActionCenterRoute() {
  return <ActionCenterPage />;
}

/** My dashboard's own route (ADR 0122): the v2 screen, with its own frame. */
export function DashboardsRoute() {
  return <DashboardsPage />;
}

/** One machine's page (`/analytics/machines/:id`, an id or a code): the v2 screen, in the v2 shell. */
export function MachinePageRoute() {
  const { id = '' } = useParams();
  return (
    // eslint-disable-next-line i18next/no-literal-string -- a group, a section and a screen id, not copy
    <LiveFrame entry={{ group: 'machines', section: 'machines', screen: 'machine-page' }}>
      {(nav) => <MachinePage key={id} id={id} nav={nav} />}
    </LiveFrame>
  );
}

/**
 * One of Today's drill-downs (`/analytics/today/drill/:kind`, Bhaven's review rows 18 and 19); an unknown kind goes
 * to Today. Response and repair read their own route, the rest the engine's figures.
 */
export function TodayDrillRoute() {
  const { kind = '' } = useParams();
  if (isTimeKind(kind))
    return (
      // eslint-disable-next-line i18next/no-literal-string -- a group, a section and a screen id, not copy
      <LiveFrame entry={{ group: 'today', section: 'today', screen: 'dashboard' }}>
        {(nav) => <TimeDrillPage key={kind} kind={kind} nav={nav} />}
      </LiveFrame>
    );
  const found = DRILL_KINDS.find((k): k is DrillKind => k === kind);
  if (!found) return <Navigate to="/analytics/today" replace />;
  return (
    // eslint-disable-next-line i18next/no-literal-string -- a group, a section and a screen id, not copy
    <LiveFrame entry={{ group: 'today', section: 'today', screen: 'dashboard' }}>
      {(nav) => <TodayDrillPage key={found} kind={found} nav={nav} />}
    </LiveFrame>
  );
}

/** The Action Center has its own route; a link that names it as a screen of Today goes there. */
function ownRoute(group: string | undefined, screen: string | null) {
  return group === 'today' && screen === 'action-center' ? (
    <Navigate to={ACTION_CENTER_PATH} replace />
  ) : null;
}

/** The face itself: `/analytics` opens on Today; an unknown group falls back to it (no 404 screen). */
export function AnalyticsFace() {
  const { group } = useParams();
  const [params] = useSearchParams();
  const found = groupFor(group);
  if (!found) return <Navigate to="/analytics/today" replace />;
  const own = ownRoute(group, params.get('screen'));
  if (own) return own;
  return liveScreen(group, params.get('screen'));
}
