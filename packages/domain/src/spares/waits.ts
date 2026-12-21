import { SPARE_WAIT, waitsOf } from '../insights/waits.js';
import type { InsightEvent } from '../insights/types.js';

/**
 * Minutes a job waited for a spare (ADR 0090). The waits themselves are the wait insight's (`waitsOf`): a pause runs
 * to the next resume or close, and time spent cancelled before a restore is not waiting. This file only picks the
 * waits whose reason is the spare reason and that were not for a vendor: the insight files a vendor wait under the
 * vendor even when its reason also says "spare" or "part", and the two must count one wait the same way.
 */
export type WaitEvent = Pick<InsightEvent, 'ticketId' | 'type' | 'at' | 'reason'> & {
  /** The vendor flag the pause was recorded with; absent or null when it was recorded with none. */
  isVendor?: boolean | null;
};

/** What the plant's list says of a wait reason: its own words for it, and whether it means "waiting for a vendor". */
export interface WaitReasonFacts {
  label: string;
  isVendor: boolean;
}

/** `reason` is the pause's reason code; `label` the plant's own words for it, when the caller knows them. */
export const isSpareReason = (reason: string | null, label = ''): boolean =>
  SPARE_WAIT.test(`${reason ?? ''} ${label}`);

/**
 * Per ticket, the minutes of its spare waits that began inside the period. A wait still open counts nothing yet.
 * `reasonOf` gives what the plant's list says of a reason code, so a reason the plant worded itself is recognised
 * and a vendor reason is left to the vendor. The flag recorded on the pause wins over the list's, as in the insight.
 */
export function spareWaitMinutes(
  events: readonly WaitEvent[],
  from: string,
  to: string,
  reasonOf: (reason: string) => WaitReasonFacts | string | undefined = () => undefined,
): Map<string, number> {
  const forSpare = (wait: { reason: string; isVendor: boolean | null }): boolean => {
    const found = reasonOf(wait.reason);
    // A bare string is the plant's label alone, with no vendor flag.
    const facts = typeof found === 'string' ? { label: found, isVendor: false } : found;
    if (wait.isVendor ?? facts?.isVendor === true) return false;
    return isSpareReason(wait.reason, facts?.label);
  };
  const byTicket = new Map<string, InsightEvent[]>();
  for (const event of events) {
    const own = byTicket.get(event.ticketId) ?? [];
    own.push({ ...event, isVendor: event.isVendor ?? null });
    byTicket.set(event.ticketId, own);
  }
  const minutes = new Map<string, number>();
  for (const [id, own] of byTicket) {
    const waits = waitsOf({ id }, own).filter(
      (wait) => wait.at >= from && wait.at < to && forSpare(wait),
    );
    if (waits.length > 0)
      minutes.set(
        id,
        waits.reduce((sum, wait) => sum + wait.minutes, 0),
      );
  }
  return minutes;
}
