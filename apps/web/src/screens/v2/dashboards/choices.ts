import type { DashboardItem } from '@uptimo/shared';
import type { FiguresReply } from '@uptimo/shared/analytics';
import { widgetOf, type WidgetFilter } from '@uptimo/domain/widgets';
import type { Translate } from '../figures/read.js';
import { figureParts, pagesIn, type Grid } from './parts.js';

/**
 * What a card's own settings offer (ADR 0120): for each filter its widget allows and its shape uses, the choices the
 * figure really has. Nothing is offered that the engine's answer does not hold, so a saved choice always draws.
 */
export type Choice = {
  filter: WidgetFilter;
  label: string;
  /** The card's value now, as an option key ('' when the card sets none). */
  value: string;
  /** Whether the keys are positions (saved as numbers) or names (saved as text). */
  numeric: boolean;
  options: { key: string; label: string }[];
};

const ROWS = [5, 8, 10, 15, 20];
/** Which filters each shape reads; `column` and `series` are the two kinds of trend (down the rows, or along the months). */
const USES: Readonly<Record<string, readonly WidgetFilter[]>> = {
  number: ['years', 'page', 'measure'],
  table: ['years', 'page', 'table', 'rows'],
  ranked: ['years', 'page', 'table', 'column', 'rows'],
  chart: ['years', 'page', 'table', 'column', 'rows'],
  trend: ['years', 'page', 'table', 'column', 'series'],
  finding: [],
};

const position = (value: unknown): number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : 0;
const numbered = (labels: readonly string[]): { key: string; label: string }[] =>
  labels.map((label, at) => ({ key: String(at), label }));

function gridChoices(item: DashboardItem, grid: Grid | undefined, t: Translate): Choice[] {
  if (!grid) return [];
  const name = grid.header[0] === '#' ? 1 : 0;
  const columns = numbered(grid.header).filter((each) => Number(each.key) > name);
  const column: Choice = {
    filter: 'column',
    label: t('dsh.set.column'),
    value: String(position(item.scope.column) || name + 1),
    numeric: true,
    options: columns,
  };
  const series: Choice = {
    filter: 'series',
    label: t('dsh.set.series'),
    value: typeof item.scope.series === 'string' ? item.scope.series : '',
    numeric: false,
    options: grid.rows.flatMap((row) =>
      row[name] ? [{ key: row[name]!, label: row[name]! }] : [],
    ),
  };
  if (item.shape === 'trend') return 'column' in item.scope ? [column] : [series];
  return [column];
}

function figureChoices(
  item: DashboardItem,
  key: string,
  reply: FiguresReply,
  t: Translate,
): Choice[] {
  const pages = pagesIn(reply, key);
  const parts = figureParts(reply, key, item.scope.page, t);
  if (typeof parts === 'string') return [];
  const at = position(item.scope.table);
  return [
    {
      filter: 'page',
      label: t('dsh.set.page'),
      value: typeof item.scope.page === 'string' ? item.scope.page : '',
      numeric: false,
      options: pages.length > 1 ? pages.map((page) => ({ key: page.id, label: page.title })) : [],
    },
    {
      filter: 'measure',
      label: t('dsh.set.measure'),
      value: String(position(item.scope.measure)),
      numeric: true,
      options: numbered(parts.measures.map((measure) => measure.label)),
    },
    {
      filter: 'table',
      label: t('dsh.set.table'),
      value: String(at),
      numeric: true,
      options: numbered(
        parts.grids.map((grid, index) => grid.title ?? t('dsh.set.untitled', { n: index + 1 })),
      ),
    },
    ...gridChoices(item, parts.grids[at], t),
  ];
}

/** The settings a card shows, in the order they narrow: years, page, which part, which column or row, how many rows. */
export function choicesOf(
  item: DashboardItem,
  reply: FiguresReply | undefined,
  years: readonly number[],
  t: Translate,
): Choice[] {
  const def = widgetOf(item.widget);
  if (!def) return [];
  const uses = USES[item.shape] ?? [];
  const found: Choice[] = [
    {
      filter: 'years',
      label: t('dsh.set.years'),
      value: typeof item.scope.years === 'string' ? item.scope.years : '',
      numeric: false,
      options: [
        { key: 'all', label: t('dsh.set.years.all') },
        ...years.map((year) => ({ key: String(year), label: String(year) })),
      ],
    },
    ...(def.source.type === 'figure' && reply
      ? figureChoices(item, def.source.figure, reply, t)
      : []),
    {
      filter: 'rows',
      label: t('dsh.set.rows'),
      value: String(typeof item.scope.rows === 'number' ? item.scope.rows : 8),
      numeric: true,
      options: ROWS.map((n) => ({ key: String(n), label: String(n) })),
    },
  ];
  const usesRows = def.source.type === 'insight' ? item.shape === 'table' : uses.includes('rows');
  return found.filter(
    (choice) =>
      def.filters.includes(choice.filter) &&
      (choice.filter === 'rows' ? usesRows : uses.includes(choice.filter)) &&
      // One thing to pick from is no choice. Years always offers "same as the page" beside its own.
      (choice.filter === 'years' || choice.options.length > 1),
  );
}
