import type { FiguresReply } from '@uptimo/shared/analytics';
import type { MonthDays } from '../../ui/chart/chart-months.js';

/**
 * What a month chart needs to name its part months (ADR 0321), from the figures read the frame already holds: the run
 * date, the plant's first record, and the year a label without one is in (a one-year span's own, else the run's).
 */
export function monthDaysOf(
  reply: Pick<FiguresReply, 'asOf' | 'firstDay' | 'period'> | undefined,
): MonthDays | null {
  if (!reply) return null;
  const { period } = reply;
  const oneYear = period && period.from.slice(0, 4) === period.to.slice(0, 4);
  const year = Number((oneYear ? period.from : reply.asOf).slice(0, 4));
  return { asOf: reply.asOf, year, ...(reply.firstDay ? { firstDay: reply.firstDay } : {}) };
}
