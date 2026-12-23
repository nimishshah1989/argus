import type { MonthDays } from '../../chart/chart-months.js';
import type { PrintedCell, PrintedTable } from './printed-table.js';

/**
 * Quarter columns on a month-by-month table (Nimish, 23 Dec 2026; ADR 0322): after the table's own columns, one column
 * per calendar quarter and one for the whole read, each the AVERAGE PER MONTH of the months it covers. Only for tables
 * of counts and hours: a rate (MTTR, MTBF, BD %) averaged over months is not the quarter's rate, and the screen has only
 * the printed months, not the quarter's totals, so a rate table is left as it is. A table that already prints its
 * quarters (the old software's "Q1 Avg") keeps its own.
 *
 * Which months count: the ones the plant has records for, from its first record's month to the run's own month. A
 * month the engine prints as "no records" is left out, not counted as a zero; a dash is a month with records and none
 * of the thing, so it is a zero. The run's quarter, not over yet, reads "(so far)".
 */

export interface QuarterWords {
  /** `Q{{n}} avg/month` */
  quarter: (n: number, yy: string) => string;
  soFar: (label: string) => string;
  /** The whole read's column: "Year avg/month", or "Period avg/month" across years. */
  whole: (years: number) => string;
  note: string;
}

const NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const HEAD = /^([A-Z][a-z]{2})(?:[ -]'?(\d{2}|\d{4}))?$/;
/** A title or heading that names a rate or an average: such a table gets no quarter averages. */
const RATE = /%|\bMTTR\b|\bMTBF\b|\brate\b|availab|\bavg\b|average|per machine|\/ machine|share/i;
/** A table that counts a stock (machines on the register), where an average per month means nothing. */
const STOCK = /\badded\b|register/i;
const QUARTER_HEAD = /^Q[1-4]\b/;
const DASH = '—';
const NONE = 'no records';

type MonthColumn = { at: number; month: string };

function monthColumns(table: PrintedTable, year: number): MonthColumn[] {
  return table.header.flatMap((h, at) => {
    const found = HEAD.exec(h.label.trim());
    const index = found ? NAMES.indexOf(found[1]!) : -1;
    if (!found || index < 0) return [];
    const digits = found[2];
    const full =
      digits === undefined ? year : digits.length === 2 ? 2000 + Number(digits) : Number(digits);
    return [{ at, month: `${full}-${String(index + 1).padStart(2, '0')}` }];
  });
}

/** Whether a table gets quarter columns at all. */
export function takesQuarters(table: PrintedTable, year: number): boolean {
  if (RATE.test(table.title) || STOCK.test(table.title)) return false;
  if (table.header.some((h) => QUARTER_HEAD.test(h.label.trim()))) return false;
  const months = monthColumns(table, year);
  if (months.length < 3) return false;
  return !months.some(({ at }) => RATE.test(table.header[at]!.label));
}

/** The number a cell opens with: "11.8 (0.4%)" is 11.8 hours, its share of the year aside. */
const LEADING = /^(\d[\d,]*(?:\.\d+)?)/;

/** A month cell's value for the average: a number, a dash as zero, null for "no records" or nothing printed. */
export function cellValue(cell: PrintedCell | undefined): number | null {
  const text = cell?.text.trim() ?? '';
  if (text === DASH || text === '-') return 0;
  if (text === '' || text.toLowerCase() === NONE) return null;
  const found = LEADING.exec(text);
  return found ? Number(found[1]!.replaceAll(',', '')) : null;
}

/** The decimals the months print (at most one), so an average reads like the months beside it. */
const decimalsOf = (table: PrintedTable, columns: readonly MonthColumn[]): number =>
  table.rows.some((cells) =>
    columns.some(({ at }) => /^\d[\d,]*\.\d/.test(cells[at]?.text.trim() ?? '')),
  )
    ? 1
    : 0;

export const averageOf = (values: readonly (number | null)[]): number | null => {
  const present = values.filter((value): value is number => value !== null);
  return present.length === 0 ? null : present.reduce((sum, v) => sum + v, 0) / present.length;
};

/** An average as the table prints it: months in whole numbers give whole-number averages unless one is a fraction. */
const printed = (value: number | null, decimals: number): PrintedCell =>
  value === null
    ? { text: DASH, sort: -1, chips: [] }
    : {
        text: value.toLocaleString('en-IN', {
          minimumFractionDigits: decimals,
          maximumFractionDigits: Math.max(decimals, 1),
        }),
        sort: value,
        chips: [],
      };

const lastDayOfQuarter = (day: string): boolean => {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  return m % 3 === 0 && new Date(Date.UTC(y, m, 0)).getUTCDate() === d;
};

/**
 * The table with its quarter columns and the read's own average, or the table as it was when it takes none. `days`
 * is the read's run date and first record (the frame's MonthDaysContext); without it a table gets no quarters, since
 * the months before the records or after the run would count as zeros.
 */
export function withQuarters(
  table: PrintedTable,
  days: MonthDays | null | undefined,
  words: QuarterWords,
): PrintedTable {
  if (!days || !takesQuarters(table, days.year)) return table;
  const first = (days.firstDay ?? '0000-01').slice(0, 7);
  const last = days.asOf.slice(0, 7);
  const counted = monthColumns(table, days.year).filter(
    ({ month }) => month >= first && month <= last,
  );
  if (counted.length === 0) return table;
  const groups = new Map<string, MonthColumn[]>();
  for (const column of counted) {
    const [y, m] = column.month.split('-').map(Number) as [number, number];
    const key = `${y}-${Math.ceil(m / 3)}`;
    groups.set(key, [...(groups.get(key) ?? []), column]);
  }
  const years = new Set(counted.map(({ month }) => month.slice(0, 4))).size;
  const runQuarter = `${Number(last.slice(0, 4))}-${Math.ceil(Number(last.slice(5)) / 3)}`;
  const heads = [...groups.keys()].map((key) => {
    const [y, q] = key.split('-') as [string, string];
    const label = words.quarter(Number(q), years > 1 ? y.slice(2) : '');
    return key === runQuarter && !lastDayOfQuarter(days.asOf) ? words.soFar(label) : label;
  });
  const yearRunning = groups.has(runQuarter) && !days.asOf.endsWith('-12-31');
  const decimals = decimalsOf(table, counted);
  const wholeLabel = yearRunning ? words.soFar(words.whole(years)) : words.whole(years);
  return {
    ...table,
    header: [
      ...table.header,
      ...heads.map((label) => ({ label, numeric: true, summary: true })),
      { label: wholeLabel, numeric: true, summary: true },
    ],
    rows: table.rows.map((cells) => {
      const value = (columns: readonly MonthColumn[]) =>
        printed(averageOf(columns.map(({ at }) => cellValue(cells[at]))), decimals);
      return [...cells, ...[...groups.values()].map(value), value(counted)];
    }),
    note: table.note ? `${table.note} ${words.note}` : words.note,
  };
}
