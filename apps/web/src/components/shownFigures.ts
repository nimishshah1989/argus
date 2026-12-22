import { figures, type Figures } from '@uptimo/domain';
import { isBreakdownChannel } from '@uptimo/shared';
import type { TicketDetail } from '../api.js';
import { figureInputOf } from './closeFinish.js';

type Shown = NonNullable<TicketDetail['ticket']['figures']>;

/**
 * A breakdown's figures as the ticket page, the close screen and the WhatsApp text print them (Bhaven's 22 Dec note
 * D6): the domain's `clock` rule, each moment read at its clock minute, so Response + Repair = Downtime and every
 * screen shows the same minutes. A figure set by hand stays as set, and so do each person's minutes. Imported history
 * and planned work keep their stored minutes, and nothing stored changes.
 */
export function shownFigures(detail: TicketDetail, now: Date): Shown | null {
  const { ticket } = detail;
  const stored = ticket.figures;
  if (!stored || !isBreakdownChannel(ticket.raisedChannel)) return stored;
  const closedAt = ticket.closedAt ? new Date(ticket.closedAt) : undefined;
  const counted: Figures = figures(figureInputOf(detail, closedAt ?? now, closedAt), {
    clock: true,
  });
  const shown: Shown = { ...stored, ...counted, perPerson: stored.perPerson };
  for (const key of stored.overridden ?? []) Object.assign(shown, { [key]: stored[key] });
  return shown;
}
