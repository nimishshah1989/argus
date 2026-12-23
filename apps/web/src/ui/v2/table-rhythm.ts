/**
 * Two reading aids every kit table shares (page elevation, 15 Dec 2026), worked out from the rows alone:
 * - which columns stay on one line: numbers, the grouping day and short dates (`tightColumns`);
 * - each row's band: rows of one day share a band and the band flips when the day changes (a log reads as days); a
 *   table with no date column alternates row by row.
 */
type Col<R> = {
  key: string;
  label: string;
  numeric?: boolean;
  sortBy?: (row: R) => number | string;
  group?: (row: R) => string;
  prose?: boolean;
};

/** A date column whose sort values are this long or shorter stays on one line. */
const SHORT = 16;
/** A column whose heading names a day or date groups the rows into bands. */
const DATE_HEAD = /\b(date|day|opened|closed|raised|due)\b/i;

const placeholder = <R>(sortBy: (row: R) => number | string, rows: readonly R[]) =>
  rows.every((r) => sortBy(r) === 0);

/**
 * Columns kept on one line: numbers, a column that groups the rows (its day), and a date column whose every sort value
 * is short. Everything else may wrap as before, so a table never grows wider than its card (only kit tables of nine
 * columns or more scroll inside the card; a reflowed drawer leaves the page narrower still).
 */
export function tightColumns<R>(columns: readonly Col<R>[], rows: readonly R[]): Set<string> {
  const tight = new Set<string>();
  for (const c of columns) {
    if (c.prose) continue;
    const sortBy = c.sortBy;
    const short =
      sortBy !== undefined &&
      rows.length > 0 &&
      !placeholder(sortBy, rows) &&
      rows.every((r) => String(sortBy(r)).length <= SHORT);
    if (c.numeric || c.group || (short && DATE_HEAD.test(c.label))) tight.add(c.key);
  }
  return tight;
}

/** The day a date column's sort value names: an ISO date's first 10 characters, or a timestamp's UTC day. */
function dayOf(value: number | string): string {
  if (typeof value === 'number') {
    // The day the reader sees (local time), not the UTC day: a ticket raised at 02:00 IST is on the 21st in its Date
    // cell, and a UTC key put it in the 20th's band, so a log's grey and white stopped following its dates.
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return String(value);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  }
  return /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : value;
}

/** What groups the rows: a column's own `group`, else a date column's day; none (or one value for all) → null. */
function groupOf<R>(columns: readonly Col<R>[], rows: readonly R[]): ((row: R) => string) | null {
  const own = columns.find((c) => c.group)?.group;
  const date = columns.find((c) => !c.numeric && c.sortBy && DATE_HEAD.test(c.label))?.sortBy;
  const key = own ?? (date ? (row: R) => dayOf(date(row)) : null);
  return key && new Set(rows.map(key)).size > 1 ? key : null;
}

export function rowBands<R>(columns: readonly Col<R>[], rows: readonly R[]): number[] {
  const key = groupOf(columns, rows);
  if (!key) return rows.map((_, i) => i % 2);
  let band = 0;
  let last: string | undefined;
  return rows.map((row) => {
    const day = key(row);
    if (last !== undefined && day !== last) band = 1 - band;
    last = day;
    return band;
  });
}

/**
 * Columns that say the same thing on every row (every PM at "±15 days", every job "Planned"): drawn quiet, so the
 * columns that differ carry the eye. Only a real sort value counts: a non-empty string or a number other than 0 (a
 * server-sorted column's placeholder `() => 0` never qualifies), over at least `FEW` rows.
 */
const FEW = 4;
export function quietColumns<R>(columns: readonly Col<R>[], rows: readonly R[]): Set<string> {
  const quiet = new Set<string>();
  if (rows.length < FEW) return quiet;
  for (const c of columns) {
    if (!c.sortBy || c.prose) continue;
    const values = new Set(rows.map(c.sortBy));
    const [only] = [...values];
    if (values.size === 1 && only !== 0 && only !== '') quiet.add(c.key);
  }
  return quiet;
}

/**
 * Column widths by what the column holds (Nimish, 21 Dec: "columns which do not require as much space, and columns
 * where the wrapping is happening"). Worked out from the rows' text sort values only (a number sort says nothing about
 * what the cell shows):
 * - short: every value is a word or a code (a ticket number, a machine, a shift, a code), so it stays on one line and
 *   the column is only as wide as its longest value;
 * - wide: the column is free text (declared `prose`, or its values run long on average), so it takes the spare width
 *   and wraps over fewer lines.
 */
const CODE = 14;
const LONG = 24;
const texts = <R>(c: Col<R>, rows: readonly R[]): string[] | null => {
  if (!c.sortBy || c.numeric || rows.length === 0) return null;
  const values = rows.map(c.sortBy);
  return values.every((v) => typeof v === 'string') ? (values as string[]) : null;
};
export function columnWidths<R>(
  columns: readonly Col<R>[],
  rows: readonly R[],
): { short: Set<string>; wide: Set<string> } {
  const short = new Set<string>();
  const wide = new Set<string>();
  for (const c of columns) {
    const values = texts(c, rows);
    if (c.prose) wide.add(c.key);
    if (!values || c.prose) continue;
    const filled = values.filter((v) => v.trim() !== '');
    if (filled.length === 0) continue;
    const mean = filled.reduce((sum, v) => sum + v.length, 0) / filled.length;
    if (filled.every((v) => v.length <= CODE)) short.add(c.key);
    else if (mean >= LONG) wide.add(c.key);
  }
  return { short, wide };
}

/** The reading aids for one table's rows, worked out once per render. */
export type Rhythm = {
  bands: number[];
  tight: Set<string>;
  quiet: Set<string>;
  short?: Set<string>;
  wide?: Set<string>;
};
export function rhythmOf<R>(columns: readonly Col<R>[], rows: readonly R[], shown = rows): Rhythm {
  return {
    bands: rowBands(columns, shown),
    tight: tightColumns(columns, rows),
    quiet: quietColumns(columns, rows),
    ...columnWidths(columns, rows),
  };
}

/** The attributes a cell of column `key` wears (`elevate.css` reads them). */
export const cellMarks = (rhythm: Rhythm, key: string) => ({
  'data-tight': rhythm.tight.has(key) || undefined,
  'data-quiet': rhythm.quiet.has(key) || undefined,
  'data-short': rhythm.short?.has(key) || undefined,
  'data-wide': rhythm.wide?.has(key) || undefined,
});

/**
 * A change cell the engine printed as "▲ 4.3" or "▼ −2": every report change is of a loss (breakdowns, hours lost,
 * repair hours), so up reads as loss and down as gain (Nimish, 23 Dec: colour says good or bad, not up or down). Any
 * other text has no tone.
 */
export function deltaTone(text: string): 'loss' | 'gain' | null {
  if (text.startsWith('▲')) return 'loss';
  if (text.startsWith('▼')) return 'gain';
  return null;
}
