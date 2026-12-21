import { DRILL_ROOT } from './read.js';

/**
 * Where the drill-downs of Today's response and hands-on repair cards live (Bhaven's review row 19): beside the
 * engine's drill-downs, but read from the response-repair route, so they keep their own kinds.
 */

export type TimeKind = 'response' | 'repair';
export const TIME_KINDS: readonly TimeKind[] = ['response', 'repair'];

/** The page of one card, keeping the years picked on Today. */
export function timePath(kind: TimeKind, years: string | null): string {
  const base = `${DRILL_ROOT}${kind}`;
  return years === null ? base : `${base}?years=${encodeURIComponent(years)}`;
}

export const isTimeKind = (kind: string): kind is TimeKind => TIME_KINDS.some((k) => k === kind);
