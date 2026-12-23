import { actionSpecs, actorFrom, crewFrom } from '../../../components/actionSpecs.js';
import type { Me, TicketDetail } from '../../../api.js';

/**
 * A PM job opens on its checklist (Nimish, 23 Dec: "even after clicking job open why is the checklist not coming out
 * as a checklist"): when the job is being worked and this login may file it, the page shows the PM form at once,
 * ticks saved as they are made, from Desk, Floor > PM jobs, the PM date page or a link alike. Finishing stays the
 * form's last step. Before work starts the job's main button reads "Start work and open checklist", and the form
 * opens by itself once the start lands.
 */
export function opensOnChecklist(detail: TicketDetail, me: Me | undefined): boolean {
  const { ticket } = detail;
  if (ticket.raisedChannel !== 'pm' || ticket.status !== 'working' || !me) return false;
  const actor = actorFrom(me);
  if (actor === null) return false;
  return actionSpecs(ticket, crewFrom(detail.people), actor).some(
    (spec) => spec.action === 'close' && spec.preset === 'report',
  );
}
