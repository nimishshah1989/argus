import type { Role } from '../types.js';

/**
 * The widget catalogue (ADR 0120): every capability a dashboard card can show, registered once. A widget is one
 * existing figure, insight or live-board number, never a new computation: the card draws what the engine already
 * answered, and its door opens the page that explains the same rows.
 */

/** How a card is drawn. One renderer per kind, from the kit. */
export const WIDGET_KINDS = ['number', 'trend', 'ranked', 'table', 'chart', 'finding'] as const;
export type WidgetKind = (typeof WIDGET_KINDS)[number];

/** A card's size on the grid of `GRID_COLUMNS` columns, in cells. */
export interface GridSize {
  w: number;
  h: number;
}

export const GRID_COLUMNS = 12;

/** The smallest size each kind stays readable at; a card is never saved smaller. */
export const MIN_SIZE: Readonly<Record<WidgetKind, GridSize>> = {
  number: { w: 3, h: 1 },
  finding: { w: 4, h: 2 },
  ranked: { w: 4, h: 2 },
  trend: { w: 4, h: 2 },
  chart: { w: 6, h: 3 },
  table: { w: 6, h: 3 },
};

/** The size a card gets when it is first placed. */
export const START_SIZE: Readonly<Record<WidgetKind, GridSize>> = {
  number: { w: 3, h: 1 },
  finding: { w: 6, h: 2 },
  ranked: { w: 6, h: 3 },
  trend: { w: 6, h: 3 },
  chart: { w: 6, h: 4 },
  table: { w: 12, h: 4 },
};

/**
 * What a card's own filter may set (`dashboard.items[].scope`). `years` asks the engine for a span of years, as
 * the pages do (ADR 0063). The rest pick a part of what the figure already carries: which of its pages, which
 * measure, which table, which column, which row to follow over time, and how many rows to show.
 */
export const WIDGET_FILTERS = [
  'years',
  'page',
  'measure',
  'table',
  'column',
  'series',
  'rows',
] as const;
export type WidgetFilter = (typeof WIDGET_FILTERS)[number];

export type WidgetScope = Readonly<Partial<Record<WidgetFilter, string | number>>>;

/** One way a widget can be drawn, with the part of the figure it shows when the card sets nothing. */
export interface WidgetShape {
  kind: WidgetKind;
  scope: WidgetScope;
}

/** Where a widget's number comes from. */
export type WidgetSource =
  | { type: 'figure'; figure: string }
  /** `insight` is the name the insights reply gives it (`downtimeSplit`). */
  | { type: 'insight'; insight: string }
  /** `field` is the field of the live board's reply (`stillOpen`). */
  | { type: 'live'; field: string };

/** The page that explains a card: an analytics screen by its engine id, or a route outside analytics. */
export type WidgetHome = { screen: string } | { path: string };

/**
 * What the plant must have recorded for the card to say anything, told on the card before it is added.
 * `log`: breakdowns reported and closed. `machines`: the machine list and its nameplates. `pm`: planned jobs.
 * `cost`: spares cost on reports, which no plant records yet (the figure answers "not computed").
 * `profile`: the money settings of the plant. `today`: breakdowns of the plant's own day.
 * `records`: the waits, readings and codes the insights read; thin until a few weeks of live use.
 */
export const COVERAGE_NOTES = [
  'log',
  'machines',
  'pm',
  'cost',
  'profile',
  'today',
  'records',
] as const;
export type CoverageNote = (typeof COVERAGE_NOTES)[number];

export interface WidgetDef {
  /** The catalogue key a card stores (`dashboard.items[].widget`). Never renamed: a key no longer here is skipped. */
  key: string;
  source: WidgetSource;
  /** The ways it can be drawn; the first is the one a new card gets. */
  shapes: readonly WidgetShape[];
  /** The filters a card of this widget may set. */
  filters: readonly WidgetFilter[];
  /** Who may see it. Derived from the same rules the server applies to the figure itself. */
  roles: readonly Role[];
  home: WidgetHome;
  coverage: CoverageNote;
  /** Rupees: heads and admin only (DOMAIN section 3). */
  money?: true;
}
