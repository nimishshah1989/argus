/**
 * Two reading aids every kit table shares (page elevation, 15 Dec 2026), worked out from the rows alone:
 * - which columns may wrap: only free text (a sort value that is a string longer than `LONG` characters, or a text
 *   column with no sort value); ids, dates, codes, chips and numbers stay on one line, so rows stay one line tall;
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

/** A sort value longer than this is prose, and its column may wrap. */
const LONG = 28;
/** A column whose heading names a day or date groups the rows into bands. */
const DATE_HEAD = /\b(date|day|opened|closed|raised|due)\b/i;

export function wrapColumns<R>(columns: readonly Col<R>[], rows: readonly R[]): Set<string> {
  const wrap = new Set<string>();
  for (const c of columns) {
    if (c.prose) wrap.add(c.key);
    if (c.prose !== undefined || c.numeric) continue;
    if (!c.sortBy) {
      wrap.add(c.key);
      continue;
    }
    const sortBy = c.sortBy;
    if (rows.some((r) => typeof sortBy(r) === 'string' && String(sortBy(r)).length > LONG))
      wrap.add(c.key);
  }
  return wrap;
}

/** The day a date column's sort value names: an ISO date's first 10 characters, or a timestamp's UTC day. */
function dayOf(value: number | string): string {
  if (typeof value === 'number') {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? String(value) : date.toISOString().slice(0, 10);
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

/** The three aids for one table's rows, worked out once per render. */
export type Rhythm = { bands: number[]; wrap: Set<string>; quiet: Set<string> };
export function rhythmOf<R>(columns: readonly Col<R>[], rows: readonly R[], shown = rows): Rhythm {
  return {
    bands: rowBands(columns, shown),
    wrap: wrapColumns(columns, rows),
    quiet: quietColumns(columns, rows),
  };
}

/** The attributes a cell of column `key` wears (`elevate.css` reads them). */
export const cellMarks = (rhythm: Rhythm, key: string) => ({
  'data-wrap': rhythm.wrap.has(key) || undefined,
  'data-quiet': rhythm.quiet.has(key) || undefined,
});
