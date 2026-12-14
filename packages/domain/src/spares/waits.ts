/**
 * Minutes a job waited for a spare (ADR 0090). A pause whose reason is the spare reason runs to the next resume or
 * close of the same ticket, the rule the wait insight and the ticket's own wait minutes use.
 */
export interface WaitEvent {
  ticketId: string;
  type: string;
  at: string;
  reason: string | null;
}

/** The plant names its own wait reasons; these words in the code or label mean "for a spare". */
export const isSpareReason = (reason: string | null): boolean =>
  /spare|part|material|store/i.test(reason ?? '');

/** Per ticket, the minutes of its spare waits that began inside the period. A wait still open counts nothing yet. */
export function spareWaitMinutes(
  events: readonly WaitEvent[],
  from: string,
  to: string,
): Map<string, number> {
  const minutes = new Map<string, number>();
  const open = new Map<string, WaitEvent>();
  const sorted = [...events].sort((a, b) => a.at.localeCompare(b.at));
  for (const event of sorted) {
    if (event.type === 'pause') {
      if (isSpareReason(event.reason)) open.set(event.ticketId, event);
      else open.delete(event.ticketId);
      continue;
    }
    const pause = open.get(event.ticketId);
    if (!pause || (event.type !== 'resume' && event.type !== 'close' && event.type !== 'cancel'))
      continue;
    open.delete(event.ticketId);
    if (event.type === 'cancel' || pause.at < from || pause.at >= to) continue;
    const waited = Math.max(0, Math.round((Date.parse(event.at) - Date.parse(pause.at)) / 60_000));
    minutes.set(event.ticketId, (minutes.get(event.ticketId) ?? 0) + waited);
  }
  return minutes;
}
