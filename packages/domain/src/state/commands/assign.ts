import { apply, clampAt, TransitionError } from '../helpers.js';
import type { Command, TransitionInput, TransitionResult } from '../types.js';

/**
 * A supervisor (or above) names who should take a ticket (ADR 0162): the ticket's assignee changes (and, on a job
 * waiting for pickup, who may pick it up: ADR 0219).
 * No work starts and nobody joins the crew; the person still starts or joins themselves, with their own lockout
 * confirmation, so their minutes count only from then. Who may assign is the `tickets.assign` capability.
 */
export function assign(
  input: TransitionInput,
  command: Extract<Command, { type: 'assign' }>,
): TransitionResult {
  if (!['open', 'working', 'waiting'].includes(input.ticket.status))
    throw new TransitionError('Can only assign a ticket that is not over');
  if (command.toPersonId === input.ticket.assignedToPersonId)
    throw new TransitionError('Already assigned to this person');
  if (command.toPersonId === input.ticket.leadPersonId)
    throw new TransitionError('Already running this job');
  return apply(input, {
    // On a job waiting for pickup, naming someone also re-routes the handover to them (D4, ADR 0219): otherwise a
    // job handed to someone who is away could never be picked up.
    ticket: input.ticket.handedOver
      ? { assignedToPersonId: command.toPersonId, transferToPersonId: command.toPersonId }
      : { assignedToPersonId: command.toPersonId },
    event: { type: 'assign' },
    at: clampAt(input.ctx.now, input),
    segments: input.segments,
  });
}
