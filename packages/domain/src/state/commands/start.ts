import type { WorkSegment } from '../../types.js';
import { canWork } from '../../permissions.js';
import { apply, TransitionError } from '../helpers.js';
import { clampFrom } from '../internal.js';
import type { Command, TransitionInput, TransitionResult } from '../types.js';

export function start(
  input: TransitionInput,
  command: Extract<Command, { type: 'start' }>,
): TransitionResult {
  if (input.ticket.status !== 'open') throw new TransitionError('Can only start an open ticket');
  if (input.segments.some((segment) => segment.role === 'lead' && !segment.endedAt)) {
    throw new TransitionError('Ticket already has an open lead segment');
  }
  if (
    !canWork({
      role: input.ctx.role,
      loginId: input.ctx.loginId,
      personId: input.ctx.personId,
      shared: input.ctx.shared,
      grants: input.ctx.grants,
    })
  ) {
    throw new TransitionError('Not allowed');
  }
  // A job handed over to a named person is theirs to pick up (Bhaven's demo note D4, ADR 0219).
  const receiver = input.ticket.handedOver ? input.ticket.transferToPersonId : null;
  if (receiver && command.personId !== receiver) {
    throw new TransitionError('Handed over to someone else');
  }
  // back-dating stops at the report time, or at the transfer time when picking up (not at a later update)
  const floor = input.ticket.handedOver
    ? (input.ticket.handoverSince ?? input.ticket.reportedAt)
    : input.ticket.reportedAt;
  const at = clampFrom(command.at ?? input.ctx.now, floor, input);
  const ticket = {
    status: 'working' as const,
    startedAt: at,
    leadPersonId: command.personId,
    segmentStartedAt: at,
    handedOver: false,
  };
  const event = {
    type: command.pickup ? ('pickup' as const) : ('start' as const),
    ...(command.machineStopped === undefined ? {} : { machineStopped: command.machineStopped }),
  };
  const segment: WorkSegment = { personId: command.personId, role: 'lead', startedAt: at };
  return apply(input, { ticket, event, at, segments: [...input.segments, segment] });
}
