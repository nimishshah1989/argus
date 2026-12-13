import type { TFunction } from 'i18next';
import { fill } from '../../../i18n/fill.js';
import type { PageTable } from '../../analytics/page-content.js';
import { numberIn } from '../figures/read.js';
import { tidyGlued } from '../printed-page/page-model.js';
import { unpair, type PairWords } from '../printed-page/pair.js';
import {
  cellChip,
  figureOf,
  machineChip,
  pageOf,
  type FiguresPart,
  type Page,
} from '../printed-page/printed.js';
import {
  combo,
  type Explore,
  type Grid,
  type Group,
  type Measure,
  type RankItem,
  type Ranking,
} from './model.js';

/**
 * The explorer's chart data, read from the pages the four merged screens already print (a3 MTTR and MTBF, a1 BD % and
 * PM, a2 Category and cell, the shift-calendar figures). Nothing is computed that the engine did not print: a
 * combination no page holds (BD % by category, breakdowns by month) is left out, and the switch settles around it.
 */

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** A month column: `Jan` inside one year, `Jan 25` across years (the engine's `monthLabel`). */
const isMonth = (label: string) =>
  MONTHS.includes(label.slice(0, 3)) && /^( \d{2})?$/.test(label.slice(3));
const TOTAL = /^plant total/i;

/** The column a measure lives in, by the engine's header words (each page spells them its own way). */
const HEADERS: Record<Measure, readonly string[]> = {
  count: ['# breakdowns', 'breakdowns'],
  hours: ['bd hours', 'bd hrs'],
  mttr: ['mttr (hrs)', 'mttr'],
  mtbf: ['mtbf (hrs)', 'mtbf'],
  bd: ['bd %'],
  pm: ['pm %'],
};

const columnOf = (table: PageTable, measure: Measure): number =>
  table.header.findIndex((label) => HEADERS[measure].includes(label.trim().toLowerCase()));

type Chipper = (name: string) => RankItem['chip'];

/** One group's rankings from one summary table: each measure the table has a column for. */
type From = {
  group: Group;
  measures: readonly Measure[];
  chipOf: Chipper;
  plant: Partial<Record<Measure, Ranking['plant']>>;
};

function rankingsOf(
  table: PageTable | undefined,
  { group, measures, chipOf, plant }: From,
): Explore['rank'] {
  if (!table) return {};
  const nameAt = 0;
  const hoursAt = columnOf(table, 'hours');
  const rows = table.rows.filter(
    (row) => (row[nameAt] ?? '') !== '' && !TOTAL.test(row[nameAt] ?? ''),
  );
  const found: Explore['rank'] = {};
  for (const measure of measures) {
    const at = columnOf(table, measure);
    if (at < 0) continue;
    const items = rows.flatMap((row): RankItem[] => {
      const shown = row[at] ?? '';
      const value = numberIn(shown);
      const name = row[nameAt] ?? '';
      const chip = chipOf(name);
      return value === null
        ? []
        : [
            {
              name,
              value,
              shown,
              weight: numberIn(row[hoursAt] ?? '') ?? 0,
              ...(chip ? { chip } : {}),
            },
          ];
    });
    if (items.length > 0) found[combo(group, measure)] = { items, plant: plant[measure] ?? null };
  }
  return found;
}

/** A month-by-month table as a grid of its month columns, the plant total row left out. */
function gridOf(
  table: PageTable | undefined,
  chipOf: Chipper,
  nameOf = (s: string) => s,
): Grid | undefined {
  if (!table) return undefined;
  const at = table.header.flatMap((label, i) => (isMonth(label) ? [i] : []));
  const rows = table.rows
    .filter((row) => (row[0] ?? '') !== '' && !TOTAL.test(row[0] ?? ''))
    .map((row) => {
      const name = nameOf(row[0] ?? '');
      const chip = chipOf(name);
      return {
        name,
        ...(chip ? { chip } : {}),
        cells: at.map((i) => {
          const shown = tidyGlued(row[i] ?? '');
          return { value: numberIn(shown), shown };
        }),
      };
    });
  return at.length > 0 && rows.length > 0
    ? { months: at.map((i) => table.header[i] ?? ''), rows }
    : undefined;
}

/** The plant's year figure: the last column of the plant total row. */
function plantOf(table: PageTable | undefined): Ranking['plant'] {
  const row = table?.rows.find((r) => TOTAL.test(r[0] ?? ''));
  const shown = row?.[row.length - 1] ?? '';
  const value = numberIn(shown);
  return value === null ? null : { value, shown };
}

const starts = (page: Page | null, prefix: string): PageTable | undefined =>
  page?.tables.find((table) => table.title.startsWith(prefix));

/** Both measures of a paired month-on-month matrix, or nothing when it is not one. */
const halves = (table: PageTable | undefined, pair: PairWords) =>
  (table ? unpair(table, pair) : null) ?? [undefined, undefined];

const FOUR = ['count', 'hours', 'mttr', 'mtbf'] as const;

/** The year figures of the shift split, its plant total row as the plant's MTTR and MTBF. */
function shiftRanks(split: Page | null, none: Chipper): Explore['rank'] {
  const shifts = split?.tables.find((table) => columnOf(table, 'hours') >= 0);
  const total = shifts?.rows.find((row) => TOTAL.test(row[0] ?? ''));
  const totalOf = (m: Measure) => {
    const shown = shifts && total ? (total[columnOf(shifts, m)] ?? '') : '';
    const value = numberIn(shown);
    return value === null ? null : { value, shown };
  };
  return rankingsOf(shifts, {
    group: 'shift',
    measures: FOUR,
    chipOf: none,
    plant: { mttr: totalOf('mttr'), mtbf: totalOf('mtbf') },
  });
}

/** Everything the chart can draw, from the reply's pages; empty records when the engine printed none of them. */
export function exploreOf(reply: FiguresPart, t: TFunction, pair: PairWords): Explore {
  const page = (key: string) => pageOf(figureOf(reply, key), t);
  const [a3, a1, map] = [page('a3-mttr-mtbf'), page('a1-bd-pm'), page('shift-kpis.breakdown-map')];
  const cellName = (n: string) => (/^\d+$/.test(n) ? fill(t('v2r.cell'), { n }) : n);
  const cell: Chipper = (name) => (name === '' ? undefined : cellChip(cellName(name)));
  const machine: Chipper = (name) => (name === '' ? undefined : machineChip(name));
  const none: Chipper = () => undefined;
  const [cellMttr, cellMtbf] = halves(starts(a3, 'Month-on-Month MTTR & MTBF — Cell-wise'), pair);
  const [ageMttr, ageMtbf] = halves(starts(a3, 'Month-on-Month MTTR & MTBF — Age Band-wise'), pair);
  const [cellBd, cellPm] = halves(starts(a1, 'Month-on-Month — BD % and PM %'), pair);
  const plant = {
    mttr: plantOf(cellMttr),
    mtbf: plantOf(cellMtbf),
    bd: plantOf(cellBd),
    pm: plantOf(cellPm),
  };
  const month: Explore['month'] = {
    [combo('cell', 'mttr')]: gridOf(cellMttr, cell),
    [combo('cell', 'mtbf')]: gridOf(cellMtbf, cell),
    [combo('age', 'mttr')]: gridOf(ageMttr, none),
    [combo('age', 'mtbf')]: gridOf(ageMtbf, none),
    [combo('cell', 'bd')]: gridOf(cellBd, cell),
    [combo('cell', 'pm')]: gridOf(cellPm, cell),
    [combo('cell', 'hours')]: gridOf(starts(a1, 'Month-on-Month — BD Hours by Cell'), cell),
    [combo('machine', 'hours')]: gridOf(starts(map, 'By machine — BD hours by month'), machine),
    [combo('shift', 'hours')]: gridOf(starts(map, 'By shift — BD hours by month'), none),
  };
  const from = (group: Group, chipOf: Chipper, measures: readonly Measure[] = FOUR) => ({
    group,
    measures,
    chipOf,
    plant,
  });
  return {
    rank: {
      ...rankingsOf(starts(a3, 'By Category'), from('category', none)),
      ...rankingsOf(starts(a3, 'By Cell'), from('cell', cell)),
      ...rankingsOf(starts(a1, 'By Cell — Detail'), from('cell', cell, ['bd', 'pm'])),
      ...rankingsOf(starts(a3, 'By Machine Age Band'), from('age', none)),
      ...rankingsOf(starts(a3, 'By Individual Machine'), from('machine', machine)),
      ...shiftRanks(page('shift-kpis.shift-split'), none),
    },
    month: Object.fromEntries(Object.entries(month).filter(([, grid]) => grid !== undefined)),
  };
}
