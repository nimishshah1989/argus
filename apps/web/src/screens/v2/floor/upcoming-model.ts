import type { PmRequestItem } from '@uptimo/shared';

/** The Floor's "Upcoming PM" (ADR 0316): pure rules over `GET /pm/upcoming`; the words come from the catalogue. */
export type UpcomingPm = PmRequestItem;

const ENDED: readonly string[] = ['done', 'missed', 'cancelled'];
const DAY_MS = 86_400_000;

/**
 * The machines production has to take back, newest first; the PMs under way, then those ahead, soonest first; and the
 * other finished ones, newest first.
 */
export function splitUpcoming(items: readonly UpcomingPm[]): {
  take: UpcomingPm[];
  ahead: UpcomingPm[];
  ended: UpcomingPm[];
} {
  const over = (item: UpcomingPm) => ENDED.includes(item.stage);
  const lastDay = (item: UpcomingPm) => item.doneOn ?? item.plannedOn;
  const waits = (item: UpcomingPm) => item.handover?.waitsFor === 'production';
  const idle = (item: UpcomingPm) => Number(item.stage !== 'in_progress');
  const ended = items.filter(over).sort((a, b) => lastDay(b).localeCompare(lastDay(a)));
  return {
    take: ended.filter(waits),
    ahead: items.filter((item) => !over(item)).sort((a, b) => idle(a) - idle(b)),
    ended: ended.filter((item) => !waits(item)),
  };
}

/** The cells the list has, in reading order ("Cell 2" before "Cell 10"). */
export const cellsOf = (items: readonly { cell: string | null }[]): string[] =>
  [...new Set(items.flatMap((item) => (item.cell ? [item.cell] : [])))].sort((a, b) =>
    a.localeCompare(b, undefined, { numeric: true }),
  );

export const inCell = <T extends { cell: string | null }>(items: readonly T[], cell: string): T[] =>
  items.filter((item) => cell === '' || item.cell === cell);

/** When the PM is, seen from today: today, tomorrow, in N days, past its day, or the day it was done. */
export function dueWords(
  item: Pick<UpcomingPm, 'plannedOn' | 'doneOn' | 'stage'>,
  today: string,
): { key: string; day: string; n: number } {
  const n = Math.round((Date.parse(item.plannedOn) - Date.parse(today)) / DAY_MS);
  const at = (key: string, day = item.plannedOn) => ({ key: `pmreq.due.${key}`, day, n });
  if (item.stage === 'done') return at('done', item.doneOn ?? item.plannedOn);
  if (ENDED.includes(item.stage)) return at('ended');
  if (n < 0) return at('late');
  return at(n === 0 ? 'today' : n === 1 ? 'tomorrow' : 'in');
}
