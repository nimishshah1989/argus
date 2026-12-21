import { LOGIN_ROLES, type BoardToday } from '@uptimo/shared';
import { FIGURES, type FigureDef } from '../analytics/registry.js';
import type { Insights } from '../insights/index.js';
import { canAnalytics, canLiveBoard, canMoney } from '../permissions/views.js';
import type { ActorContext, Role } from '../types.js';
import type {
  CoverageNote,
  WidgetDef,
  WidgetFilter,
  WidgetHome,
  WidgetKind,
  WidgetScope,
  WidgetShape,
} from './types.js';

const actor = (role: Role): ActorContext => ({
  role,
  loginId: '',
  personId: null,
  shared: false,
  cell: null,
});
const rolesWhere = (may: (ctx: ActorContext) => boolean): readonly Role[] =>
  (LOGIN_ROLES as readonly Role[]).filter((role) => may(actor(role)));

/** Who reads the figures and the insights, who reads rupees, and who sees the live board: the server's own rules. */
export const ANALYTICS_ROLES = rolesWhere(canAnalytics);
export const MONEY_ROLES = rolesWhere((ctx) => canAnalytics(ctx) && canMoney(ctx));
/**
 * The floor sees the live board only where the plant switched that on, and its phone is the report form: the operator
 * has no dashboard in either case (ADR 0120 decision 5), so no live card names the operator.
 */
export const LIVE_ROLES = rolesWhere((ctx) => ctx.role !== 'operator' && canLiveBoard(ctx, false));

const shape = (kind: WidgetKind, scope: WidgetScope = {}): WidgetShape => ({ kind, scope });
const number = (measure?: number) => shape('number', measure === undefined ? {} : { measure });
const table = (at: number, rows = 8) => shape('table', { table: at, rows });
const ranked = (at: number, column: number, rows = 8) =>
  shape('ranked', { table: at, column, rows });
const chart = (at: number, column: number, rows = 10) =>
  shape('chart', { table: at, column, rows });
/** A table with a column per month: one row followed over the year (`series` names the row when the card picks one). */
const byMonth = (at: number) => shape('trend', { table: at });
/** A table with a row per month or year: one column followed down the rows. */
const overRows = (at: number, column: number) => shape('trend', { table: at, column });

/** The page that explains each Dashboard figure; every other figure is explained by its own screen. */
const DASHBOARD_HOME: Readonly<Record<string, string>> = {
  'dashboard.total-machines': 'registers',
  'dashboard.utilities': 'registers',
  'dashboard.dg-sets': 'registers',
  'dashboard.cnc-machines': 'registers',
  'dashboard.conventional-machines': 'registers',
  'dashboard.process-machines': 'registers',
  'dashboard.expansion-timeline': 'registers',
  'dashboard.total-breakdowns': 'breakdown-log',
  'dashboard.total-downtime-hours': 'breakdown-log',
  'dashboard.no-downtime-hours': 'breakdown-log',
  'dashboard.plant-events': 'breakdown-log',
  'dashboard.avg-complaints-per-day': 'breakdown-log',
  'dashboard.avg-bd-hours-per-day': 'breakdown-log',
  'dashboard.pm-hours': 'a1-bd-pm',
  'dashboard.plant-bd-pct': 'a1-bd-pm',
  'dashboard.fleet-availability': 'a1-bd-pm',
  'dashboard.avg-bd-hours-per-machine': 'a2-category-cell',
  'dashboard.breakdown-free': 'a3-mttr-mtbf',
  'dashboard.costliest-problems': 'a10-problems',
  'dashboard.bubble-chart': 'compare',
  'machine-page': 'registers',
  reliability: 'registers',
};

/**
 * How each figure can be drawn, and which part of it a new card shows. The numbers are positions in what the engine
 * prints for the figure (its measures and its tables, in its own order); `apps/web` has a test that draws every
 * shape here from the frozen engine reply, so a position that stops existing fails there.
 * A figure not named here is one number.
 */
const FIGURE_SHAPES: Readonly<Record<string, readonly WidgetShape[]>> = {
  'dashboard.costliest-problems': [shape('ranked', { rows: 8 }), shape('table', { rows: 8 })],
  'dashboard.bubble-chart': [shape('chart')],
  'dashboard.expansion-timeline': [shape('trend')],
  'data-checklist': [number(), shape('table', { rows: 12 })],
  registers: [number(0), table(0), ranked(0, 1), chart(0, 1)],
  'cell-change-log': [number(), shape('table', { rows: 8 })],
  'a7-footprint': [number(0), table(0), ranked(0, 4), chart(1, 2), overRows(3, 3)],
  'a8-age': [number(0)],
  'machine-page': [shape('table', { rows: 8 }), shape('ranked', { rows: 8 })],
  'oem-analytics': [number(0), table(0), ranked(1, 2)],
  'breakdown-log': [table(0)],
  // Its month table of breakdown hours prints the share inside each cell; the PM hours one prints one number a cell.
  'a1-bd-pm': [number(5), table(0), ranked(0, 3), chart(0, 3), byMonth(3)],
  'a2-category-cell': [ranked(0, 3), table(0), chart(1, 3)],
  // No trend: its month table pairs an MTTR row with an unlabelled MTBF row. MTTR by month is the annual report's.
  'a3-mttr-mtbf': [ranked(0, 4), table(0), chart(1, 4)],
  'a4-manpower': [number(2), ranked(0, 3), table(0), byMonth(3)],
  'a5-energy': [shape('ranked', { rows: 8 }), shape('table', { rows: 8 })],
  'a6-why-why': [table(0)],
  'a10-problems': [number(3), ranked(0, 4), table(0), chart(1, 3)],
  'a9-bottleneck-forecast': [number(0), table(0), ranked(0, 10)],
  'forecast-lab': [table(0), overRows(1, 1)],
  compare: [table(1)],
  'team-focus': [number(0)],
  'money-matters': [number(2), ranked(1, 2), table(1)],
  'fix-finder': [number(0), table(0)],
  'action-center': [table(0), ranked(0, 1)],
  'monthly-report': [ranked(0, 2), table(0)],
  'annual-report': [overRows(0, 2), table(0), ranked(2, 6), chart(3, 3)],
  'shift-kpis.compare': [table(0), number(0)],
  'shift-kpis.shift-split': [table(0), ranked(0, 2), chart(0, 2)],
  'shift-kpis.backlog': [number(), shape('table', { rows: 8 })],
  'pm-compliance': [number(), shape('table')],
  'shift-kpis.breakdown-map': [number(0), table(1), byMonth(1), ranked(0, 12)],
  reliability: [shape('ranked', { rows: 8 }), shape('table', { rows: 8 })],
};

/** What each figure needs the plant to have recorded; a figure not named reads the breakdown log. */
const FIGURE_COVERAGE: Readonly<Record<string, CoverageNote>> = {
  'dashboard.total-machines': 'machines',
  'dashboard.utilities': 'machines',
  'dashboard.dg-sets': 'machines',
  'dashboard.cnc-machines': 'machines',
  'dashboard.conventional-machines': 'machines',
  'dashboard.process-machines': 'machines',
  'dashboard.expansion-timeline': 'machines',
  'dashboard.pm-hours': 'pm',
  registers: 'machines',
  'cell-change-log': 'machines',
  'a7-footprint': 'machines',
  'a5-energy': 'machines',
  'pm-compliance': 'pm',
  'compare.spares-cost': 'cost',
  'team-focus.cost': 'cost',
  'action-center.spares-spend': 'cost',
  'money-matters': 'profile',
};

/** The filters a shape's own scope implies, plus the year choice where the engine cuts the figure to a span. */
function filtersOf(shapes: readonly WidgetShape[], years: boolean): readonly WidgetFilter[] {
  const found = new Set<WidgetFilter>(years ? ['years'] : []);
  for (const each of shapes) {
    for (const key of Object.keys(each.scope) as WidgetFilter[]) found.add(key);
    // A trend over a table of months follows one row: the card may name which.
    if (each.kind === 'trend' && each.scope.table !== undefined && each.scope.column === undefined)
      found.add('series');
  }
  return [...found];
}

function figureWidget(figure: FigureDef): WidgetDef {
  const shapes = FIGURE_SHAPES[figure.key] ?? [number()];
  return {
    key: `figure.${figure.key}`,
    source: { type: 'figure', figure: figure.key },
    shapes,
    // `reads` absent: the engine cuts the figure to the years asked (ADR 0063); the others are never cut.
    filters: filtersOf(shapes, figure.reads === undefined),
    roles: figure.money ? MONEY_ROLES : ANALYTICS_ROLES,
    home: { screen: DASHBOARD_HOME[figure.key] ?? figure.screen },
    coverage: FIGURE_COVERAGE[figure.key] ?? 'log',
    ...(figure.money ? { money: true as const } : {}),
  };
}

/**
 * The thirteen insights by the name the reply gives them, and the question page that prints each (ADR 0077). The
 * type makes a fourteenth insight a compile error here until it is registered.
 */
type InsightName = Exclude<keyof Insights, 'asOf' | 'inbox'>;
export const INSIGHT_WIDGETS: Readonly<Record<InsightName, { key: string; screen: string }>> = {
  downtimeSplit: { key: 'downtime-split', screen: 'a3-mttr-mtbf' },
  waits: { key: 'waits', screen: 'a3-mttr-mtbf' },
  firstFix: { key: 'first-fix', screen: 'a3-mttr-mtbf' },
  responseHours: { key: 'response-hours', screen: 'a3-mttr-mtbf' },
  failureModes: { key: 'failure-modes', screen: 'a3-mttr-mtbf' },
  handover: { key: 'handover', screen: 'a3-mttr-mtbf' },
  reliabilityAdvice: { key: 'reliability-advice', screen: 'registers' },
  changes: { key: 'changes', screen: 'registers' },
  coverClaims: { key: 'cover-claims', screen: 'registers' },
  pmDrift: { key: 'pm-drift', screen: 'registers' },
  coverage: { key: 'coverage', screen: 'a4-manpower' },
  pmEffect: { key: 'pm-effect', screen: 'a4-manpower' },
  dataHealth: { key: 'data-health', screen: 'data-checklist' },
};

const insightWidget = (name: InsightName): WidgetDef => ({
  key: `insight.${INSIGHT_WIDGETS[name].key}`,
  // The name the reply gives the insight, so a card reads `reply[source.insight]`.
  source: { type: 'insight', insight: name },
  shapes: [shape('finding'), shape('table', { rows: 8 })],
  filters: ['rows'],
  roles: ANALYTICS_ROLES,
  home: { screen: INSIGHT_WIDGETS[name].screen },
  coverage: 'records',
});

/**
 * The live board's own numbers of the plant's day (`GET /board/today`), for the logins that read no figures: the
 * card's key and the field of the reply it shows.
 */
export const LIVE_FIELDS = {
  tickets: 'tickets',
  'still-open': 'stillOpen',
  'not-started': 'notStarted',
  response: 'responseMin',
  repair: 'repairMin',
  waiting: 'waitingMin',
} as const satisfies Record<string, keyof BoardToday>;
export const LIVE_BOARD_PATH = '/desk/board';

const liveWidget = (key: keyof typeof LIVE_FIELDS): WidgetDef => ({
  key: `live.${key}`,
  source: { type: 'live', field: LIVE_FIELDS[key] },
  shapes: [number()],
  filters: [],
  roles: LIVE_ROLES,
  home: { path: LIVE_BOARD_PATH },
  coverage: 'today',
});

/**
 * Figures that are no card: Today's drill-downs (Bhaven's review row 18) are the pages behind Today's tiles, whose own
 * figures are the cards. Their values are row lists for one page, with no number or table a card could draw.
 */
const NOT_CARDS: ReadonlySet<string> = new Set(['dashboard.drills', 'dashboard.drills-free']);

/** The catalogue: every figure but the drill-downs, every insight and the live board's numbers, each exactly once. */
export const WIDGETS: readonly WidgetDef[] = [
  ...FIGURES.filter((figure) => !NOT_CARDS.has(figure.key)).map(figureWidget),
  ...(Object.keys(INSIGHT_WIDGETS) as InsightName[]).map(insightWidget),
  ...(Object.keys(LIVE_FIELDS) as (keyof typeof LIVE_FIELDS)[]).map(liveWidget),
];

const BY_KEY: ReadonlyMap<string, WidgetDef> = new Map(WIDGETS.map((each) => [each.key, each]));

export const widgetOf = (key: string): WidgetDef | undefined => BY_KEY.get(key);

/** The routes outside analytics a card may open. */
export const HOME_PATHS: readonly string[] = [LIVE_BOARD_PATH];

/** The analytics screens a card may open: the screens the figures themselves live on. */
export const HOME_SCREENS: ReadonlySet<string> = new Set(FIGURES.map((figure) => figure.screen));

export const isHome = (home: WidgetHome): boolean =>
  'screen' in home ? HOME_SCREENS.has(home.screen) : HOME_PATHS.includes(home.path);
