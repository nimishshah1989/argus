import { looseText, searchNeedle, searchScore } from '@uptimo/domain/search';
import type { Meaning } from './takeaway.js';

/** What a v2 table shows: search, one filter chip, one sort, and the rows (every row unless a size is asked). */
export type SortDir = 'asc' | 'desc';
export type TableQuery<R> = {
  query: string;
  text: (row: R) => string;
  filter?: (row: R) => boolean;
  sortBy?: (row: R) => number | string;
  dir?: SortDir;
  page: number;
  size?: number;
};
export type TablePage<R> = {
  rows: R[];
  total: number;
  from: number;
  to: number;
  pages: number;
  page: number;
};

export const PAGE_SIZE = 10;

/** A code as people type it (ADR 0353): kept here for the screens that already import it from the kit. */
export { looseText };

/**
 * The rows that match, in order, cut to the asked page (clamped to the last page there is). A search ranks rows the
 * way every Uptimo search does (ADR 0353): the code that is the text first, then codes that start with it, then the
 * rest, words in any order and a small typing mistake allowed; the asked sort orders rows that match equally.
 */
export function tablePage<R>(all: R[], q: TableQuery<R>): TablePage<R> {
  const size = q.size ?? PAGE_SIZE;
  const needle = searchNeedle(q.query);
  const scored = all.flatMap((row, at) => {
    if (q.filter && !q.filter(row)) return [];
    const score = needle.plain === '' ? 0 : searchScore(needle, q.text(row));
    return needle.plain !== '' && score === 0 ? [] : [{ row, at, score }];
  });
  const by = q.sortBy;
  const sign = q.dir === 'asc' ? 1 : -1;
  scored.sort((a, b) => {
    if (a.score !== b.score) return b.score - a.score;
    if (!by) return a.at - b.at;
    const x = by(a.row);
    const y = by(b.row);
    return (
      sign *
        (typeof x === 'number' && typeof y === 'number'
          ? x - y
          : String(x).localeCompare(String(y))) || a.at - b.at
    );
  });
  const rows = scored.map((hit) => hit.row);
  const total = rows.length;
  const pages = Math.max(1, Math.ceil(total / size));
  const page = Math.min(Math.max(1, q.page), pages);
  // An unbounded size is one page of every row (Bhaven's review row 33); 0 × Infinity would be NaN.
  const start = Number.isFinite(size) ? (page - 1) * size : 0;
  const shown = rows.slice(start, start + size);
  return { rows: shown, total, pages, page, from: total ? start + 1 : 0, to: start + shown.length };
}

/**
 * The rows worst first by `value` (ticket 620, UX rule 63): largest first when high is worse, smallest first when low
 * is worse. Rows with equal values keep their order; a value that is not finite goes last. Never changes `rows`.
 */
export function worstFirst<R>(rows: R[], value: (row: R) => number, worse: Meaning['worse']): R[] {
  const rank = (r: R) => {
    const v = value(r);
    return Number.isFinite(v) ? (worse === 'high' ? -v : v) : Infinity;
  };
  // Array.sort is stable, so equal values keep their order; Infinity (not finite) sorts last.
  return [...rows].sort((a, b) => {
    const x = rank(a);
    const y = rank(b);
    return x === y ? 0 : x < y ? -1 : 1;
  });
}

/**
 * A measure cell's bar length, 0 to 1: `value` over the scale, the scale being the larger of the column's `largest`
 * value and the `target` when there is one. 0 when the scale is not above 0, or the value is not finite or below 0.
 * Never above 1.
 */
export function barOf(value: number, largest: number, target?: number): number {
  const scale = Math.max(largest, target ?? 0);
  if (!(scale > 0) || !Number.isFinite(value) || value < 0) return 0;
  return Math.min(1, value / scale);
}

/** The value is on the bad side of the meaning's target (equal meets it). No target: false. */
export function missesTarget(value: number, meaning: Meaning): boolean {
  const target = meaning.target?.value;
  if (target === undefined) return false;
  return meaning.worse === 'high' ? value > target : value < target;
}

/**
 * How many worst-first rows a table shows before its tail folds (UX rule 63). With a target: the number of values that
 * miss it, clamped to 3–5; without one: 5. When folding would hide one row or none, every row shows: the result is
 * then `values.length`.
 */
export function foldAt(values: number[], meaning: Meaning): number {
  const n = meaning.target
    ? Math.min(5, Math.max(3, values.filter((v) => missesTarget(v, meaning)).length))
    : 5;
  return values.length - n <= 1 ? values.length : n;
}

/** A key made for the code (`fixg|Door …`, a uuid, a row number), not for reading out on the row's buttons. */
const CODE_KEY = /\||^\d+$|[0-9a-f]{8}-[0-9a-f]{4}-/i;

/**
 * What a row's buttons say they open ("Open TC-04"): its label, else its key when that reads as a name, else its
 * first column's words (link check, 30 Dec: buttons read "Open 0" and "Open ww|<uuid>").
 */
export function rowName<R>(
  row: R,
  key: (row: R) => string,
  label: ((row: R) => string) | undefined,
  first: (row: R) => number | string,
): string {
  const given = label?.(row);
  if (given) return given;
  const own = key(row);
  if (!CODE_KEY.test(own)) return own;
  return String(first(row)).trim().slice(0, 60) || own;
}
