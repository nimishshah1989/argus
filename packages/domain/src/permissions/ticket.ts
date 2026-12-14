import type { ActorContext, TicketContext } from '../types.js';
import { has, type Grantee } from './capabilities.js';

function isOwn(ctx: ActorContext, ticket: TicketContext): boolean {
  return ctx.loginId === ticket.raisedLoginId;
}

function isLeadOrPrimary(ctx: ActorContext, ticket: TicketContext): boolean {
  return Boolean(
    ctx.personId &&
    (ticket.leadPersonId === ctx.personId ||
      ticket.crew.some((member) => member.personId === ctx.personId && member.role === 'primary')),
  );
}

export function canRaise(ctx: ActorContext): boolean {
  return has(ctx, 'tickets.raise');
}

export function canCancel(ctx: ActorContext, ticket: TicketContext): boolean {
  if (has(ctx, 'tickets.cancel_any'))
    return ticket.status !== 'closed' && ticket.status !== 'cancelled';
  return has(ctx, 'tickets.cancel_own') && isOwn(ctx, ticket) && !ticket.startedAt;
}

/** Whether cancelling is this login's to ask for on any ticket at all; the answer needs no ticket. */
export function canCancelAtAll(ctx: Grantee): boolean {
  return has(ctx, 'tickets.cancel_any') || has(ctx, 'tickets.cancel_own');
}

export function canWork(ctx: ActorContext): boolean {
  return has(ctx, 'tickets.work');
}

export function canClose(ctx: ActorContext, ticket: TicketContext): boolean {
  if (has(ctx, 'tickets.close_any')) return true;
  return has(ctx, 'tickets.close_own') && (ctx.shared || isLeadOrPrimary(ctx, ticket));
}

export function canLateReport(ctx: ActorContext): boolean {
  return has(ctx, 'tickets.late_report');
}

/**
 * Who may acknowledge a ticket (DOMAIN §2: "assignee or any on-duty technician"): the person it is assigned to, or
 * a person on the duty roster for the shift now running. Nobody else, an admin included (an admin can still start the
 * ticket, which stops the clock too). A shared login with no acting person has nobody to look up, so it never passes.
 * The roster side is the caller's answer for the acting person (vendor-level lines do not count).
 */
export function canAcknowledge(
  ctx: ActorContext,
  facts: { onRoster: boolean; assignedToActor: boolean },
): boolean {
  if (ctx.personId === null || !has(ctx, 'tickets.acknowledge')) return false;
  return facts.onRoster || facts.assignedToActor;
}

/**
 * Why this person cannot acknowledge this ticket now, or null when they can: the one rule behind the acknowledge
 * command and the `canAcknowledge` flag on every ticket reply. The permission answer comes before any state check,
 * so a refusal that is about the person reads the same on every ticket.
 */
export function acknowledgeRefusal(
  ctx: ActorContext,
  ticket: { status: string; assignedToPersonId: string | null },
  facts: { onRoster: boolean; alreadyAcknowledged: boolean },
): string | null {
  const assignedToActor = ctx.personId !== null && ticket.assignedToPersonId === ctx.personId;
  if (!canAcknowledge(ctx, { onRoster: facts.onRoster, assignedToActor })) return 'Not allowed';
  if (!['open', 'working'].includes(ticket.status))
    return `Ticket is ${ticket.status}: nothing to acknowledge`;
  return facts.alreadyAcknowledged ? 'Ticket is already acknowledged' : null;
}

/** The events after which the acknowledge clock has stopped: the first start or pickup, or an acknowledge. */
export const ACK_CLOCK_STOPS: readonly string[] = ['start', 'pickup', 'acknowledge'];

/**
 * Whether to offer the Acknowledge button: the command would take it, and the acknowledge clock is still running.
 * The command itself still takes an acknowledge after a start (a later "seen" is allowed); the button does not
 * ask for one once the work has begun.
 */
export function offersAcknowledge(
  ctx: ActorContext,
  ticket: { status: string; assignedToPersonId: string | null },
  facts: { onRoster: boolean; clockStopped: boolean },
): boolean {
  if (facts.clockStopped) return false;
  return (
    acknowledgeRefusal(ctx, ticket, { onRoster: facts.onRoster, alreadyAcknowledged: false }) ===
    null
  );
}

export function canRestore(ctx: ActorContext): boolean {
  return has(ctx, 'tickets.restore');
}

export function canCorrect(ctx: ActorContext): boolean {
  return has(ctx, 'tickets.correct');
}

/**
 * Who may print a breakdown PDF (DOMAIN §3). An operator gets the breakdowns they reported; a shared floor login
 * also gets every breakdown on a machine in its own cell; maintenance, supervisors, heads and admins get all; the
 * board gets none.
 */
export function canBreakdownPdf(
  ctx: ActorContext,
  ticket: { raisedLoginId: string | null; cell: string | null },
): boolean {
  if (has(ctx, 'reports.breakdown_pdf_all')) return true;
  if (!has(ctx, 'reports.breakdown_pdf_own')) return false;
  if (isOwn(ctx, { raisedLoginId: ticket.raisedLoginId } as TicketContext)) return true;
  return ctx.shared && ctx.cell != null && ctx.cell === ticket.cell;
}

/** Whether the breakdown PDF rule needs this login's cell: only a login held to its own reports. */
export function breakdownPdfNeedsCell(ctx: Grantee): boolean {
  return !has(ctx, 'reports.breakdown_pdf_all') && has(ctx, 'reports.breakdown_pdf_own');
}

/**
 * Technicians and the board never answer a sign-off (DOMAIN §3); this is the check that needs no ticket. A bare role
 * name is still taken, and answers with that role's built-in capabilities.
 */
export function canAnswerHandbackAtAll(who: string | Grantee): boolean {
  const ctx = typeof who === 'string' ? ({ role: who } as Grantee) : who;
  return has(ctx, 'tickets.handback_any') || has(ctx, 'tickets.handback_own');
}

/** Held to its own tickets and its own cell's machines when answering a sign-off (DOMAIN §3: the operator). */
export function handbackOwnOnly(ctx: Grantee): boolean {
  return !has(ctx, 'tickets.handback_any') && has(ctx, 'tickets.handback_own');
}

/**
 * DOMAIN §3: an operator answers for a ticket their login raised, one they reported themselves, or one on a machine
 * in their login's cell (`sameCell`, decided where the cells are known); supervisors and above answer any.
 */
export function canAnswerHandback(
  ctx: ActorContext,
  ticket: { raisedLoginId: string | null; reportedByPersonId: string | null },
  sameCell: boolean,
): boolean {
  if (has(ctx, 'tickets.handback_any')) return true;
  if (!has(ctx, 'tickets.handback_own')) return false;
  const reporter = ctx.personId !== null && ctx.personId === ticket.reportedByPersonId;
  return ctx.loginId === ticket.raisedLoginId || reporter || sameCell;
}
