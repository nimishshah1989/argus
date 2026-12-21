import type { Column } from './data-table.js';
import { BAR_COLUMNS, marks, scaled, topIndexes, type ColumnLook } from './table-look.js';

/** The table's measure column, when a screen declared one (ticket 620). */
export const measureOf = <R,>(columns: Column<R>[]) => columns.find((c) => c.meaning);

/** A column's look: the declared one, else the measure's (worse when high: a loss; when low: a gain). */
export const lookOf = <R,>(c: Column<R>): ColumnLook | undefined =>
  c.look ?? (c.meaning ? (c.meaning.worse === 'high' ? 'loss' : 'gain') : undefined);

export const numberOf = <R,>(c: Column<R>, row: R): number => {
  const v = c.meaning ? c.meaning.value(row) : c.sortBy?.(row);
  return typeof v === 'number' && Number.isFinite(v) ? v : Number.NaN;
};

/** What a table needs to colour its cells (ADR 0061): each scaled column's largest value, the ranked column and its top rows, and bars or tints. */
export type Looks<R> = {
  largest: Record<string, number>;
  ranked?: string;
  top: Set<R>;
  tint: boolean;
};

/**
 * The looks of a table over `rows` (all of them for `DataTable`, the page for `PagedTable`). The ranked column is the
 * chosen sort's, else the measure's, else the first coloured column the rows already run down, else the first coloured
 * one; its top rows are marked only when that column has a coloured meaning.
 */
export function looksOf<R>(columns: Column<R>[], rows: R[], sorted?: string): Looks<R> {
  const toned = columns.filter((c) => c.numeric && scaled(lookOf(c)));
  const largest = Object.fromEntries(
    toned.map((c) => [
      c.key,
      Math.max(0, ...rows.map((r) => numberOf(c, r)).filter(Number.isFinite)),
    ]),
  );
  const coloured = toned.filter((c) => marks(lookOf(c)));
  // Untouched, a table is ranked by the coloured column its rows already run down (the engine's order).
  const downward = (c: Column<R>) =>
    rows.every((r, i) => i === 0 || !(numberOf(c, r) > numberOf(c, rows[i - 1] as R)));
  const key =
    sorted ?? columns.find((c) => c.meaning)?.key ?? (coloured.find(downward) ?? coloured[0])?.key;
  const by = columns.find((c) => c.key === key);
  const ranked = by && by.numeric && marks(lookOf(by)) ? by : undefined;
  const top = ranked
    ? new Set([...topIndexes(rows.map((r) => numberOf(ranked, r)))].map((at) => rows[at] as R))
    : new Set<R>();
  return { largest, ranked: ranked?.key, top, tint: toned.length > BAR_COLUMNS };
}

/** Text longer than this shows only its highlight until asked for the rest (ADR 0065). */
export const LONG_TEXT = 80;

/** A long text's lead: the words before its first colon, when they are short enough to be a heading. */
export const leadOf = (text: string): string | undefined => {
  const at = text.indexOf(': ');
  return at > 0 && at <= 60 ? text.slice(0, at) : undefined;
};
