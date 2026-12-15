import type { DashboardItem } from '@uptimo/shared';
import type { Role } from '../types.js';
import { widgetOf } from './catalogue.js';
import {
  GRID_COLUMNS,
  START_SIZE,
  type GridSize,
  type WidgetKind,
  type WidgetScope,
} from './types.js';

/** One card of a default dashboard before it has a place: the widget, how it is drawn, and a size when not the usual. */
type Card = readonly [widget: string, kind: WidgetKind, size?: GridSize, scope?: WidgetScope];

/**
 * Lays cards on the grid in reading order: left to right, a new row when the next card does not fit. A card with no
 * scope of its own takes the scope its widget gives that shape, so a default card and a card added by hand are the same.
 */
export function layOut(cards: readonly Card[]): DashboardItem[] {
  let x = 0;
  let y = 0;
  let rowHeight = 0;
  return cards.map(([widget, kind, size, scope]) => {
    const { w, h } = size ?? START_SIZE[kind];
    if (x + w > GRID_COLUMNS) {
      x = 0;
      y += rowHeight;
      rowHeight = 0;
    }
    const given = scope ?? widgetOf(widget)?.shapes.find((each) => each.kind === kind)?.scope ?? {};
    const item: DashboardItem = { widget, shape: kind, scope: { ...given }, w, h, x, y };
    x += w;
    rowHeight = Math.max(rowHeight, h);
    return item;
  });
}

const HALF: GridSize = { w: 6, h: 3 };
const WIDE: GridSize = { w: 12, h: 4 };
const BIG_NUMBER: GridSize = { w: 4, h: 2 };

/** The shift's own day, for the logins that read no figures: what came in, what is still open, how fast it moved. */
const LIVE: readonly Card[] = [
  ['live.still-open', 'number', BIG_NUMBER],
  ['live.not-started', 'number', BIG_NUMBER],
  ['live.tickets', 'number', BIG_NUMBER],
  ['live.response', 'number', BIG_NUMBER],
  ['live.repair', 'number', BIG_NUMBER],
  ['live.waiting', 'number', BIG_NUMBER],
];

/**
 * The dashboard each role opens to before anyone changes anything (ADR 0120), as data. An admin's saved dashboard for
 * a role replaces the one here for that plant. Every card is in the catalogue and open to its role
 * (`tools/widget-catalogue.test.ts`), and none holds more than `SOFT_LIMIT` cards: the page exists to show where the trouble is.
 */
export const DEFAULT_DASHBOARDS: Readonly<Partial<Record<Role, readonly DashboardItem[]>>> = {
  // Technician: the day's work, from the live board.
  technician: layOut(LIVE),
  // The TV on the wall: the same six, drawn large.
  board: layOut(LIVE.map(([widget, kind]) => [widget, kind, { w: 4, h: 3 }] as const)),
  // Supervisor (the technician lead and planner): the queue, who carries it, and what keeps coming back.
  supervisor: layOut([
    ['live.still-open', 'number'],
    ['live.not-started', 'number'],
    ['live.response', 'number'],
    ['figure.shift-kpis.backlog', 'number'],
    ['figure.action-center', 'table', HALF],
    ['figure.a4-manpower', 'ranked', HALF],
    ['insight.first-fix', 'finding'],
    ['insight.waits', 'finding'],
    ['figure.pm-compliance', 'number'],
    ['figure.dashboard.breakdown-free', 'number'],
    ['figure.data-checklist', 'number', { w: 6, h: 1 }],
  ]),
  // Maintenance head: how the fleet ran, where the hours went, and whether the fixes and the PM are holding.
  head: layOut([
    ['figure.dashboard.fleet-availability', 'number'],
    ['figure.dashboard.plant-bd-pct', 'number'],
    ['figure.dashboard.total-downtime-hours', 'number'],
    ['figure.dashboard.breakdown-free', 'number'],
    ['figure.dashboard.costliest-problems', 'ranked', HALF],
    ['figure.annual-report', 'trend', HALF, { table: 0, column: 4 }],
    ['figure.a9-bottleneck-forecast', 'table', WIDE],
    ['insight.downtime-split', 'finding'],
    ['insight.pm-effect', 'finding'],
    ['figure.pm-compliance', 'number'],
    ['figure.team-focus', 'number'],
    ['figure.action-center', 'ranked', HALF],
  ]),
  // Plant head: availability and its cost, by cell and by month.
  plant_head: layOut([
    ['figure.dashboard.fleet-availability', 'number'],
    ['figure.dashboard.plant-bd-pct', 'number'],
    ['figure.dashboard.total-downtime-hours', 'number'],
    ['figure.money-matters', 'number'],
    ['figure.annual-report', 'trend', HALF],
    ['figure.a2-category-cell', 'chart', HALF],
    ['figure.a9-bottleneck-forecast', 'ranked', HALF],
    ['figure.dashboard.costliest-problems', 'ranked', HALF],
    ['insight.downtime-split', 'finding'],
    ['insight.data-health', 'finding'],
  ]),
  // Admin (the director): the money, the year, and how the plant grew.
  admin: layOut([
    ['figure.dashboard.fleet-availability', 'number'],
    ['figure.money-matters', 'number'],
    ['figure.dashboard.total-downtime-hours', 'number'],
    ['figure.dashboard.total-machines', 'number'],
    ['figure.money-matters', 'ranked', HALF],
    ['figure.annual-report', 'trend', HALF],
    ['figure.annual-report', 'chart', HALF],
    ['figure.dashboard.expansion-timeline', 'trend', HALF],
    ['figure.dashboard.bubble-chart', 'chart', WIDE],
    ['insight.cover-claims', 'finding'],
    ['insight.data-health', 'finding'],
  ]),
};

/** Past this many cards the screen warns: more cards is how a page stops saying where the trouble is. */
export const SOFT_LIMIT = 12;

/** The roles that open to a dashboard of their own. The operator's phone is the floor form and nothing else. */
export const DASHBOARD_ROLES = Object.keys(DEFAULT_DASHBOARDS) as Role[];
