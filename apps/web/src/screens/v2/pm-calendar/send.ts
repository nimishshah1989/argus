import { schedulePm } from '../../../api.js';
import { movePmDate } from '../pm-dates/api.js';
import type { SendMove } from './move.js';

/**
 * The calendar's one write, by what the chip is (ADR 0148). A planned PM date moves itself, so production is asked
 * again and its notice restarts, never a new job. A plan's projection (a machine with no date) and an open PM job no
 * date holds keep the old move, `POST /pm/reschedule`, with its Monday–Saturday, tolerance and full-day rules, under
 * the attempt's idempotency key.
 */
export const sendPmMove: SendMove = async (body, key) => {
  if (body.occurrenceId !== null) {
    const moved = await movePmDate(body.occurrenceId, 'move', { plannedOn: body.scheduledOn });
    return { scheduledOn: moved.plannedOn };
  }
  const job = {
    machineId: body.machineId,
    planId: body.planId,
    ticketId: body.ticketId,
    scheduledOn: body.scheduledOn,
  };
  return schedulePm(job, key);
};
