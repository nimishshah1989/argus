import { SPARE_WAIT, waitsOf } from '../insights/waits.js';
import type { InsightEvent } from '../insights/types.js';

/**
 * Minutes a job waited for a spare (ADR 0090). The waits themselves are the wait insight's (`waitsOf`): a pause runs
 * to the next resume or close, and time spent cancelled before a restore is not waiting. This file only picks the
 * waits whose reason is the spare reason.
 */
export type WaitEvent = Pick<InsightEvent, 'ticketId' | 'type' | 'at' | 'reason'>;

/** `reason` is the pause's reason code; `label` the plant's own words for it, when the caller knows them. */
export const isSpareReason = (reason: string | null, label = ''): boolean =>
  SPARE_WAIT.test(`${reason ?? ''} ${label}`);

/**
 * Per ticket, the minutes of its spare waits that began inside the period. A wait still open counts nothing yet.
 * `labelOf` gives the plant's label of a reason code, so a reason the plant renamed is still recognised.
 */
export function spareWaitMinutes(
  events: readonly WaitEvent[],
  from: string,
  to: string,
  labelOf: (reason: string) => string = () => '',
): Map<string, number> {
  const byTicket = new Map<string, InsightEvent[]>();
  for (const event of events) {
    const own = byTicket.get(event.ticketId) ?? [];
    own.push({ ...event, isVendor: null });
    byTicket.set(event.ticketId, own);
  }
  const minutes = new Map<string, number>();
  for (const [id, own] of byTicket) {
    const waits = waitsOf({ id }, own).filter(
      (wait) => wait.at >= from && wait.at < to && isSpareReason(wait.reason, labelOf(wait.reason)),
    );
    if (waits.length > 0)
      minutes.set(
        id,
        waits.reduce((sum, wait) => sum + wait.minutes, 0),
      );
  }
  return minutes;
}
