import { addDays, type PmFiguresReply } from '@uptimo/shared';
import type { FigureData } from '../../../ui/v2/figure-tile.js';
import type { Translate } from '../figures/read.js';
import { PM_DATES_HREF } from './model.js';

/**
 * How PM went (ADR 0098 on screen): on time, the overdue list and the breakdowns that followed a PM, read from
 * `GET /api/v1/pm/figures`. Pure, so the tiles and the lists can be tested without a page.
 */

/** The lists behind the three tiles, chosen with `?result=`. */
export const RESULTS = ['overdue', 'missed', 'after'] as const;
export type Result = (typeof RESULTS)[number];

/** The anchor of the section, so a tile lands on its list. */
export const RESULTS_ANCHOR = 'pm-results';

/** The last twelve months by planned day, today included: 365 days, inside the route's one-year cap. */
export const resultsPeriod = (today: string): { from: string; to: string } => ({
  from: addDays(today, -364),
  to: today,
});

/** The dates production and maintenance have finished with: the ones the on-time share is out of. */
export const decidedOf = (o: PmFiguresReply['onTime']): number =>
  o.onTime + o.early + o.late + o.missed + o.pastTolerance;

/** The PMs that a breakdown followed, as rows: only those with at least one breakdown. */
export const followedRows = (reply: PmFiguresReply): PmFiguresReply['breakdownsAfter']['rows'] =>
  reply.breakdownsAfter.rows.filter((row) => row.breakdowns.length > 0);

/** How many rows each list holds, for the list switch. */
export const resultCounts = (reply: PmFiguresReply): Record<Result, number> => ({
  overdue: reply.overdue.length,
  missed: reply.missed.length,
  after: followedRows(reply).length,
});

/** The list to open: the one asked for, else the first that has rows (overdue first: it can still be saved). */
export function resultOf(asked: string | null, counts: Record<Result, number>): Result {
  if ((RESULTS as readonly string[]).includes(asked ?? '')) return asked as Result;
  return RESULTS.find((key) => counts[key] > 0) ?? 'overdue';
}

const hrefOf = (result: Result) => `${PM_DATES_HREF}?result=${result}#${RESULTS_ANCHOR}`;

/** The three result tiles, number first; each opens the list behind it in the section below. */
export function resultTiles(reply: PmFiguresReply, t: Translate): FigureData[] {
  const after = reply.breakdownsAfter;
  const pastWindow = reply.overdue.filter((row) => row.pastTolerance).length;
  const pct = (n: number | null) =>
    n === null ? t('pmdates.res.none') : t('pmdates.res.pct', { n });
  return [
    // No second on-time rate here: PM compliance at the top of the page is the plant's one figure (23 Dec check),
    // so this tile counts the missed dates behind it instead.
    {
      id: 'pm-dates.missed',
      label: t('pmdates.res.missed'),
      value: String(reply.missed.length),
      sub: t('pmdates.res.missed.sub'),
      status: reply.missed.length > 0 ? 'watch' : 'good',
      link: { href: hrefOf('missed'), label: t('pmdates.res.list.missed.name') },
    },
    {
      id: 'pm-dates.overdue',
      label: t('pmdates.res.overdue'),
      value: String(reply.overdue.length),
      sub: t('pmdates.res.overdue.sub', { n: pastWindow }),
      status: pastWindow > 0 ? 'bad' : reply.overdue.length > 0 ? 'watch' : 'good',
      link: { href: hrefOf('overdue'), label: t('pmdates.res.list.overdue.name') },
    },
    {
      id: 'pm-dates.after',
      label: t('pmdates.res.after'),
      value: pct(after.sharePct),
      sub: t('pmdates.res.after.sub', {
        n: after.followed,
        of: after.judged,
        days: after.windowDays,
      }),
      status: after.sharePct === null ? 'neutral' : after.followed > 0 ? 'watch' : 'good',
      link: { href: hrefOf('after'), label: t('pmdates.res.list.after.name') },
    },
  ];
}
