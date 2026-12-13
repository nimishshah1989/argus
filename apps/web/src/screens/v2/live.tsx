import { Fragment, type ReactElement } from 'react';
import { Navigate } from 'react-router-dom';
import { AgeView } from './age/View.js';
import { AnnualReportView } from './annual-report/View.js';
import { ExplorerView } from './mttr-mtbf/ExplorerView.js';
import type { ExplorerModel } from './mttr-mtbf/explorer.js';
import type { Preset } from './mttr-mtbf/model.js';
import type { NavItem } from '../../ui/v2/shell.js';
import { ComparePage } from './compare/Page.js';
import { DataChecklistLive } from './data-checklist/Page.js';
import { DashboardPage } from './dashboard/Page.js';
import { BottleneckView } from './bottleneck/View.js';
import { BreakdownLogPage } from './breakdown-log/Page.js';
import { EnergyView } from './energy/View.js';
import { FixFinderView } from './fix-finder/View.js';
import { ForecastLabView } from './forecast-lab/View.js';
import { GuidePage } from './guide/View.js';
import { LiveInsights } from './insights/Insights.js';
import { FootprintView } from './footprint/View.js';
import { ManpowerView } from './manpower/View.js';
import { MonthlyReportView } from './monthly-report/View.js';
import { MoneyMattersView } from './money-matters/View.js';
import { RegistersView } from './machines-register/View.js';
import { OemLive } from './oem/OemLive.js';
import { PmCalendarPage } from './pm-calendar/Page.js';
import { ProblemAnalysisView } from './problem-analysis/View.js';
import { TeamFocusLive } from './team-focus/TeamFocusLive.js';
import { WhyWhyLive } from './why-why/WhyWhyLive.js';
import { FORECAST, ModelFrame, type LiveEntry } from './live-frame.js';
import { CellChangeLogPage, ModelPage, screenOf } from './live-pages.js';

type Shell = { nav: NavItem[]; title: string };

/**
 * The v2 screens that are live: each renders at the URL its v1 page had, inside the v2 shell, with the data and the role
 * rules v1 used. `AnalyticsFace` renders exactly what `liveScreen` returns.
 */
type Live = LiveEntry & { page: () => ReactElement };

/** The Breakdown explorer on one of its routes, with its insight blocks (ADR 0077). */
const explorer = (preset: Preset) => (model: ExplorerModel, shell: Shell) => (
  <ExplorerView
    model={model}
    preset={preset}
    // eslint-disable-next-line i18next/no-literal-string -- a page id, not a word
    insights={<LiveInsights page="explorer" />}
    {...shell}
  />
);

const LIVE: readonly Live[] = [
  { group: 'today', section: 'today', screen: 'dashboard', page: () => <DashboardPage /> },
  {
    group: 'breakdowns',
    section: 'problems',
    screen: 'breakdown-log',
    page: () => <BreakdownLogPage />,
  },
  { group: 'pm', section: 'people', screen: 'pm-calendar', page: () => <PmCalendarPage /> },
  { group: 'machines', section: 'machines', screen: 'compare', page: () => <ComparePage /> },
  {
    group: 'machines',
    section: 'machines',
    screen: 'cell-change-log',
    page: () => <CellChangeLogPage />,
  },
  {
    group: 'machines',
    section: 'machines',
    screen: 'registers',
    page: () => (
      <ModelPage
        entry={screenOf('machines', 'machines', 'registers')}
        screen="machines-register"
        title="v2m.title.register"
        draw={(model, shell) => (
          <RegistersView model={model} insights={<LiveInsights page="register" />} {...shell} />
        )}
      />
    ),
  },
  {
    group: 'machines',
    section: 'machines',
    screen: 'a8-age',
    page: () => (
      <ModelPage
        entry={screenOf('machines', 'machines', 'a8-age')}
        screen="age"
        title="v2m.title.age"
        draw={(model, shell) => <AgeView model={model} {...shell} />}
      />
    ),
  },
  {
    group: 'machines',
    section: 'machines',
    screen: 'oem-analytics',
    page: () => (
      <ModelPage
        entry={screenOf('machines', 'machines', 'oem-analytics')}
        screen="oem"
        empty="v2m.oem.empty"
        title="v2m.title.oem"
        draw={(model, shell) => <OemLive model={model} {...shell} />}
      />
    ),
  },
  {
    group: 'machines',
    section: 'machines',
    screen: 'a7-footprint',
    page: () => (
      <ModelPage
        entry={screenOf('machines', 'machines', 'a7-footprint')}
        screen="footprint"
        title="v2m.title.footprint"
        draw={(model, shell) => <FootprintView model={model} {...shell} />}
      />
    ),
  },
  {
    group: 'breakdowns',
    section: 'problems',
    screen: 'fix-finder',
    page: () => (
      <ModelPage
        entry={screenOf('breakdowns', 'problems', 'fix-finder')}
        screen="fix-finder"
        title="analytics.screen.fix-finder"
        draw={(model, shell) => <FixFinderView model={model} {...shell} />}
      />
    ),
  },
  {
    group: 'breakdowns',
    section: 'problems',
    screen: 'a10-problems',
    page: () => (
      <ModelPage
        entry={screenOf('breakdowns', 'problems', 'a10-problems')}
        screen="problem-analysis"
        title="v2p.pa.title"
        draw={(model, shell) => <ProblemAnalysisView model={model} {...shell} />}
      />
    ),
  },
  {
    group: 'machines',
    section: 'machines',
    screen: 'a5-energy',
    page: () => (
      <ModelPage
        entry={screenOf('machines', 'machines', 'a5-energy')}
        screen="energy"
        empty="analytics.notComputed"
        title="v2e.title"
        draw={(model, shell) => <EnergyView model={model} {...shell} />}
      />
    ),
  },
  {
    group: 'breakdowns',
    section: 'problems',
    screen: 'shift-kpis',
    page: () => (
      <ModelPage
        entry={screenOf('breakdowns', 'problems', 'shift-kpis')}
        screen="mttr-mtbf"
        empty="analytics.notComputed"
        title="analytics.screen.shift-kpis"
        draw={explorer('shift-kpis')}
      />
    ),
  },
  {
    group: 'breakdowns',
    section: 'people',
    screen: 'a4-manpower',
    page: () => (
      <ModelPage
        entry={screenOf('breakdowns', 'people', 'a4-manpower')}
        screen="manpower"
        empty="analytics.notComputed"
        title="v2r.mp.title"
        draw={(model, shell) => (
          <ManpowerView model={model} insights={<LiveInsights page="manpower" />} {...shell} />
        )}
      />
    ),
  },
  {
    group: 'today',
    section: 'today',
    screen: 'data-checklist',
    page: () => (
      <ModelPage
        entry={screenOf('today', 'today', 'data-checklist')}
        screen="data-checklist"
        empty="analytics.notComputed"
        title="analytics.screen.data-checklist"
        draw={(model, shell) => (
          <DataChecklistLive
            model={model}
            insights={<LiveInsights page="checklist" />}
            {...shell}
          />
        )}
      />
    ),
  },
  {
    group: 'today',
    section: 'today',
    screen: 'team-focus',
    page: () => (
      <ModelPage
        entry={screenOf('today', 'today', 'team-focus')}
        screen="team-focus"
        empty="analytics.notComputed"
        title="analytics.screen.team-focus"
        draw={(model, shell) => <TeamFocusLive model={model} {...shell} />}
      />
    ),
  },
  {
    group: 'breakdowns',
    section: 'problems',
    screen: 'a6-why-why',
    page: () => (
      <ModelPage
        entry={screenOf('breakdowns', 'problems', 'a6-why-why')}
        screen="why-why"
        empty="analytics.notComputed"
        title="v2r.ww.title"
        draw={(model, shell) => <WhyWhyLive model={model} {...shell} />}
      />
    ),
  },
  {
    group: 'breakdowns',
    section: 'problems',
    screen: 'a1-bd-pm',
    page: () => (
      <ModelPage
        entry={screenOf('breakdowns', 'problems', 'a1-bd-pm')}
        screen="mttr-mtbf"
        empty="analytics.notComputed"
        title="v2r.bd.title"
        draw={explorer('bd-pm')}
      />
    ),
  },
  {
    group: 'breakdowns',
    section: 'problems',
    screen: 'a2-category-cell',
    page: () => (
      <ModelPage
        entry={screenOf('breakdowns', 'problems', 'a2-category-cell')}
        screen="mttr-mtbf"
        empty="analytics.notComputed"
        title="v2r.cc.title"
        draw={explorer('category-cell')}
      />
    ),
  },
  {
    group: 'breakdowns',
    section: 'problems',
    screen: 'a3-mttr-mtbf',
    page: () => (
      <ModelPage
        entry={screenOf('breakdowns', 'problems', 'a3-mttr-mtbf')}
        screen="mttr-mtbf"
        empty="analytics.notComputed"
        title="v2r.mm.title"
        draw={explorer('mttr-mtbf')}
      />
    ),
  },
  {
    group: FORECAST,
    section: 'machines',
    screen: 'a9-bottleneck-forecast',
    page: () => (
      <ModelPage
        entry={screenOf(FORECAST, 'machines', 'a9-bottleneck-forecast')}
        screen="bottleneck"
        empty="analytics.notComputed"
        title="v2b.title"
        draw={(model, shell) => <BottleneckView model={model} {...shell} />}
      />
    ),
  },
  {
    group: FORECAST,
    section: 'reports',
    screen: 'forecast-lab',
    page: () => (
      <ModelPage
        entry={screenOf(FORECAST, 'reports', 'forecast-lab')}
        screen="forecast-lab"
        empty="analytics.notComputed"
        title="analytics.screen.forecast-lab"
        draw={(model, shell) => <ForecastLabView model={model} {...shell} />}
      />
    ),
  },
  {
    group: 'reports',
    section: 'reports',
    screen: 'monthly-report',
    page: () => (
      <ModelPage
        entry={screenOf('reports', 'reports', 'monthly-report')}
        screen="monthly-report"
        empty="analytics.notComputed"
        title="analytics.screen.monthly-report"
        draw={(model, shell) => <MonthlyReportView model={model} {...shell} />}
      />
    ),
  },
  {
    group: 'reports',
    section: 'reports',
    screen: 'annual-report',
    page: () => (
      <ModelPage
        entry={screenOf('reports', 'reports', 'annual-report')}
        screen="annual-report"
        empty="analytics.notComputed"
        title="analytics.screen.annual-report"
        draw={(model, shell) => <AnnualReportView model={model} {...shell} />}
      />
    ),
  },
  {
    group: 'cost',
    section: 'reports',
    screen: 'money-matters',
    page: () => (
      <ModelPage
        entry={screenOf('cost', 'reports', 'money-matters')}
        screen="money-matters"
        empty="analytics.notComputed"
        title="analytics.screen.money-matters"
        draw={(model, shell) => <MoneyMattersView model={model} {...shell} />}
      />
    ),
  },
  { group: 'guide', section: 'guide', screen: 'guide', page: () => <GuidePage /> },
];

/** Where each live screen sits (group, rail section, screen), for the check that the rail and the tab row agree. */
export const LIVE_ENTRIES: readonly LiveEntry[] = LIVE.map(({ group, section, screen }) => ({
  group,
  section,
  screen,
}));

/**
 * The live v2 page for a group's screen (`?screen=`, or the group's first). A screen the group does not have (a
 * bookmark, a typo, the machine page's id) goes to the group's first v2 screen (ADR 0051).
 */
export function liveScreen(group: string | undefined, screen: string | null): ReactElement | null {
  const named = screen ?? FIRST[group ?? ''] ?? null;
  // Every group but Machines lists its first v2 screen first, so a miss there draws it in place; Machines redirects.
  const found =
    LIVE.find((entry) => entry.group === group && entry.screen === named) ??
    (group !== 'machines' ? LIVE.find((entry) => entry.group === group) : undefined);
  if (found) return <Fragment key={`${found.group}:${found.screen}`}>{found.page()}</Fragment>;
  // Null only for a group that does not exist; `AnalyticsFace` sends those to Today.
  return group !== undefined && group in FIRST ? fallbackScreen(group) : null;
}

/**
 * Where a miss in a known group goes (ADR 0051: no address renders a v1 page): `<Navigate replace>` to
 * `/analytics/<group>?screen=<its first v2 screen>`, and that address must itself draw a v2 screen (no redirect loop).
 * The rule `unknownMachinesScreen` applies to Machines today, made the rule for every group.
 */
export function fallbackScreen(group: string): ReactElement {
  return <Navigate to={`/analytics/${group}?screen=${FIRST[group]}`} replace />;
}

/** The screen a group's address opens with no `?screen=`. */
const FIRST: Record<string, string> = {
  machines: 'registers',
  today: 'dashboard',
  breakdowns: 'breakdown-log',
  pm: 'pm-calendar',
  reports: 'monthly-report',
  cost: 'money-matters',
  guide: 'guide',
  [FORECAST]: 'a9-bottleneck-forecast',
};

export { ModelFrame };
