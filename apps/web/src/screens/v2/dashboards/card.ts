import type { DashboardItem } from '@uptimo/shared';
import type { BoardToday } from '@uptimo/shared';
import type { FiguresReply } from '@uptimo/shared/analytics';
import { widgetOf, type WidgetDef, type WidgetHome } from '@uptimo/domain/widgets';
import type { ChartSpec } from '../../../ui/chart/chart-spec.js';
import type { TableModel } from '../../../ui/v2/domain/engine-table.js';
import { readable } from '../../../ui/v2/format.js';
import type { RankedRow } from '../../../ui/v2/ranked-bars.js';
import { isLabelHead, lookOfHeader } from '../../../ui/v2/table-look.js';
import { screenHref } from '../destinations.js';
import { numberIn, type Translate } from '../figures/read.js';
import { commonWords, tableWords } from '../figures/words.js';
import type { InsightBlock } from '../insights/block.js';
import { figureParts, type Grid, type Parts } from './parts.js';

/**
 * One dashboard card, ready to draw (ADR 0120): the widget's name and question, the page that explains it, and its
 * body by shape. A card with nothing to draw says why in `none`; it never shows a number it was not given.
 */
export type CardBody =
  | { kind: 'number'; value: string; label: string; sub: string | null }
  | { kind: 'ranked'; label: string; rows: RankedRow[] }
  | { kind: 'table'; table: TableModel }
  | { kind: 'trend' | 'chart'; spec: ChartSpec; aria: string }
  | { kind: 'finding'; title: string; sentence: string }
  | { kind: 'quiet'; line: string }
  | { kind: 'none'; why: 'notComputed' | 'withheld' | 'noRows' | 'unread' | 'gone' };

export type CardModel = {
  title: string;
  question: string;
  /** The page that explains the card; absent only for a widget the catalogue no longer has. */
  home: { href: string; label: string } | null;
  coverage: string;
  body: CardBody;
};

/** Everything the cards of one dashboard are read from. A source the login may not read, or that failed, is null. */
export type Sources = {
  /** The engine's reply for a card's years (`null` is the default read); undefined when it could not be read. */
  figures: (years: string | null) => FiguresReply | undefined;
  /** The insight blocks by their key (`downtime-split`). */
  insights: Readonly<Record<string, InsightBlock>> | null;
  board: BoardToday | null;
};

const NONE = (why: Extract<CardBody, { kind: 'none' }>['why']): CardBody => ({ kind: 'none', why });
const MONTH = /^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/i;
const index = (value: unknown, fallback: number): number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : fallback;
const count = (value: unknown, fallback: number): number =>
  Math.min(50, Math.max(1, index(value, fallback)));

/** The column a row is named by: the first, or the second when the first only numbers the rows. */
const nameColumn = (grid: Grid): number => (grid.header[0] === '#' ? 1 : 0);

/** A cell that is one number, with or without its unit ("1,136.5 hrs", "0.54%"); a date, a pair or a range is words. */
const ONE_NUMBER = /^[-(₹\s]*\d[\d,]*(?:\.\d+)?\s*(?:%|[a-zA-Z/²³ ]{1,12})?\)?$/;

/** The number a cell prints, or null when it prints none or more than one (a cell that also holds its share). */
const numberOf = (cell: string): number | null =>
  ONE_NUMBER.test(cell.trim()) ? numberIn(cell) : null;

/** A column is numbers when every row that prints something there prints one number. */
function numeric(grid: Grid, column: number): boolean {
  const cells = grid.rows
    .map((row) => row[column] ?? '')
    .filter((cell) => cell !== '—' && cell !== '');
  return cells.length > 0 && cells.every((cell) => numberOf(cell) !== null);
}

/** A row that sums the others ("PLANT TOTAL"): never ranked beside the rows it adds up. */
const isTotal = (name: string): boolean => /\btotal\b/i.test(name);

function tableOf(
  grid: Grid,
  named: { id: string; title: string },
  rows: number,
  t: Translate,
): TableModel {
  const { id, title } = named;
  const kept = grid.rows.slice(0, rows);
  return {
    id,
    title,
    // Each column colours itself as on the figure's own page (ADR 0061), read from the engine's heading.
    header: grid.header.map((label, column) => {
      const figures = numeric(grid, column) && !isLabelHead(label);
      const look = lookOfHeader(label, figures, title);
      return { label, numeric: figures, ...(look ? { look } : {}) };
    }),
    rows: kept.map((row) =>
      row.map((cell, column) => ({
        text: cell,
        sort: numeric(grid, column) ? (numberOf(cell) ?? -1) : cell,
      })),
    ),
    chips: [],
    words: tableWords(commonWords(t), title, kept.length),
  };
}

/** A table's rows by one of its number columns, largest first; a row that prints no number there is left out. */
function ranking(grid: Grid, scope: DashboardItem['scope']): RankedRow[] {
  const name = nameColumn(grid);
  const fallback = grid.header.findIndex((_, column) => column > name && numeric(grid, column));
  const column = index(scope.column, fallback);
  return grid.rows
    .flatMap((row, at) => {
      const value = numberOf(row[column] ?? '');
      const label = row[name];
      return value === null || !label || isTotal(label)
        ? []
        : [{ key: `${at}`, label, value, valueText: row[column]! }];
    })
    .sort((a, b) => b.value - a.value)
    .slice(0, count(scope.rows, 8));
}

/** One row followed across the month columns, or one column followed down the rows. */
function trendOf(grid: Grid, scope: DashboardItem['scope'], title: string): ChartSpec | null {
  const name = nameColumn(grid);
  const line = (categories: string[], values: (number | undefined)[], series: string) =>
    values.some((value) => value !== undefined)
      ? ({
          kind: 'line',
          title,
          categoryLabel: grid.header[name] ?? '',
          valueLabel: series,
          categories,
          series: [{ name: series, values }],
          draw: true,
          tooltipClass: 'v2-glass-tip',
        } satisfies ChartSpec)
      : null;
  if (scope.column !== undefined) {
    const column = index(scope.column, name + 1);
    return line(
      grid.rows.map((row) => row[name] ?? ''),
      grid.rows.map((row) => numberOf(row[column] ?? '') ?? undefined),
      grid.header[column] ?? title,
    );
  }
  const months = grid.header.flatMap((label, column) => (MONTH.test(label) ? [column] : []));
  const row = grid.rows.find((each) => each[name] === scope.series) ?? grid.rows[0];
  if (!row || months.length === 0) return null;
  return line(
    months.map((column) => grid.header[column]!),
    months.map((column) => numberOf(row[column] ?? '') ?? undefined),
    /^\d+$/.test(row[name] ?? '') ? `${grid.header[name]} ${row[name]}` : (row[name] ?? title),
  );
}

function barsOf(rows: RankedRow[], grid: Grid, scope: DashboardItem['scope'], title: string) {
  const name = nameColumn(grid);
  const column = index(scope.column, name + 1);
  return {
    kind: 'bar',
    title,
    categoryLabel: grid.header[name] ?? '',
    valueLabel: grid.header[column] ?? '',
    categories: rows.map((row) => String(row.label)),
    series: [{ name: grid.header[column] ?? title, values: rows.map((row) => row.value) }],
    horizontal: true,
    highlight: Math.min(3, rows.length),
    draw: true,
  } satisfies ChartSpec;
}

/** The rows a chart or a trend of a card holds, said in one sentence for a reader who cannot see it. */
const spoken = (title: string, spec: ChartSpec, t: Translate): string =>
  t('dsh.chart.aria', {
    title,
    n:
      spec.kind === 'scatter'
        ? spec.points.length
        : 'categories' in spec
          ? spec.categories.length
          : 0,
  });

function fromGrid(
  item: DashboardItem,
  grid: Grid | undefined,
  title: string,
  t: Translate,
): CardBody {
  if (!grid || grid.rows.length === 0) return NONE('noRows');
  if (item.shape === 'table')
    return {
      kind: 'table',
      table: tableOf(grid, { id: `dash-${item.widget}`, title }, count(item.scope.rows, 8), t),
    };
  if (item.shape === 'trend') {
    const spec = trendOf(grid, item.scope, title);
    return spec ? { kind: 'trend', spec, aria: spoken(title, spec, t) } : NONE('noRows');
  }
  const rows = ranking(grid, item.scope);
  if (rows.length === 0) return NONE('noRows');
  if (item.shape === 'ranked') return { kind: 'ranked', label: title, rows };
  const spec = barsOf(rows, grid, item.scope, title);
  return { kind: 'chart', spec, aria: spoken(title, spec, t) };
}

/**
 * A number card already wears its title in its head: the grey line under the value says only what the head does not
 * ("Fleet availability" under "Fleet availability" said nothing twice).
 */
function numberLine(
  label: string,
  sub: string | null,
  title: string,
): { label: string; sub: string | null } {
  return label.trim().toLocaleLowerCase() === title.trim().toLocaleLowerCase()
    ? { label: sub ?? '', sub: null }
    : { label, sub };
}

function figureBody(item: DashboardItem, parts: Parts, title: string, t: Translate): CardBody {
  if (item.shape === 'number') {
    const measure = parts.measures[index(item.scope.measure, 0)];
    return measure
      ? { kind: 'number', value: measure.value, ...numberLine(measure.label, measure.sub, title) }
      : NONE('noRows');
  }
  if (parts.chart && (item.shape === 'chart' || item.shape === 'trend')) {
    const empty =
      parts.chart.kind === 'scatter'
        ? parts.chart.points.length === 0
        : 'series' in parts.chart && parts.chart.series.length === 0;
    return empty
      ? NONE('noRows')
      : { kind: item.shape, spec: parts.chart, aria: spoken(title, parts.chart, t) };
  }
  return fromGrid(item, parts.grids[index(item.scope.table, 0)], title, t);
}

function insightBody(item: DashboardItem, block: InsightBlock | undefined, t: Translate): CardBody {
  if (!block) return NONE('unread');
  if (block.state !== 'finding') return { kind: 'quiet', line: block.line };
  if (item.shape !== 'table')
    return { kind: 'finding', title: block.title, sentence: block.sentence };
  const rows = block.table.rows.slice(0, count(item.scope.rows, 8));
  return {
    kind: 'table',
    table: {
      ...block.table,
      rows,
      words: tableWords(commonWords(t), block.table.title, rows.length),
    },
  };
}

/** The live board's own number of the plant's day; minutes are printed as the board prints them. */
function liveBody(field: string, board: BoardToday | null, title: string, t: Translate): CardBody {
  if (!board) return NONE('unread');
  const value = (board as Record<string, unknown>)[field];
  if (typeof value !== 'number') return { kind: 'number', value: '—', label: '', sub: null };
  const minutes = field.endsWith('Min');
  return {
    kind: 'number',
    value: minutes ? t('dsh.minutes', { n: readable(value) }) : readable(value),
    label: '',
    sub: null,
  };
}

function bodyOf(item: DashboardItem, def: WidgetDef, sources: Sources, t: Translate): CardBody {
  const title = t(`wdg.t.${def.key}`);
  if (def.source.type === 'live') return liveBody(def.source.field, sources.board, title, t);
  if (def.source.type === 'insight')
    return insightBody(item, sources.insights?.[def.key.replace(/^insight\./, '')], t);
  const years = typeof item.scope.years === 'string' ? item.scope.years : null;
  const reply = sources.figures(years);
  if (!reply) return NONE('unread');
  const parts = figureParts(reply, def.source.figure, item.scope.page, t);
  if (parts === 'absent') return NONE(def.money ? 'withheld' : 'gone');
  if (parts === 'notComputed') return NONE('notComputed');
  return figureBody(item, parts, title, t);
}

/** Where a card's door opens: the analytics screen that explains it, or a route of its own (the live board). */
export const homeHref = (home: WidgetHome): string =>
  'path' in home ? home.path : screenHref(home.screen);

/**
 * A card drawn from one of the annual report's other tables says which: "The year, month by month" over the by-cell
 * bars named the wrong picture. The month table keeps the card's own title; nothing drawn changes.
 */
function titleOf(item: DashboardItem, def: WidgetDef, sources: Sources, t: Translate): string {
  const title = t(`wdg.t.${def.key}`);
  const at = index(item.scope.table, 0);
  if (
    def.key !== 'figure.annual-report' ||
    def.source.type !== 'figure' ||
    item.shape === 'number' ||
    at === 0
  )
    return title;
  const years = typeof item.scope.years === 'string' ? item.scope.years : null;
  const reply = sources.figures(years);
  const parts = reply ? figureParts(reply, def.source.figure, item.scope.page, t) : null;
  const part = parts && typeof parts !== 'string' ? parts.grids[at]?.title : null;
  return part ? t('wdg.part.annual-report', { part: part.toLocaleLowerCase() }) : title;
}

/** One card of a dashboard as the screen draws it; null for a widget the catalogue no longer has (the card is skipped). */
export function cardOf(item: DashboardItem, sources: Sources, t: Translate): CardModel | null {
  const def = widgetOf(item.widget);
  if (!def) return null;
  const title = titleOf(item, def, sources, t);
  return {
    title,
    question: t(`wdg.q.${def.key}`),
    home: { href: homeHref(def.home), label: t('dsh.open', { page: title }) },
    coverage: t(`wdg.cov.${def.coverage}`),
    body: bodyOf(item, def, sources, t),
  };
}
