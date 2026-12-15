import { schedulePm } from '../../../api.js';
import { createPmDate, movePmDate } from '../pm-dates/api.js';
import type { SendMove } from './move.js';

/**
 * The calendar's one write, by what the chip is (ADR 0148). A planned PM date moves itself, so production is asked
 * again and its notice restarts, never a new job. A machine with no date yet gets a proposed date on the day it was
 * dropped on, so it enters the same agree-and-lock path. Only an open PM job no date holds (history from before ADR
 * 0095) still moves its job through `POST /pm/reschedule`, under the attempt's idempotency key.
 */
export const sendPmMove: SendMove = async (body, key) => {
  if (body.occurrenceId !== null) {
    const moved = await movePmDate(body.occurrenceId, 'move', { plannedOn: body.scheduledOn });
    return { scheduledOn: moved.plannedOn };
  }
  if (body.ticketId === null || body.ticketId === undefined) {
    const created = await createPmDate({ machineId: body.machineId, plannedOn: body.scheduledOn });
    return { scheduledOn: created.plannedOn };
  }
  const job = {
    machineId: body.machineId,
    planId: body.planId,
    ticketId: body.ticketId,
    scheduledOn: body.scheduledOn,
  };
  return schedulePm(job, key);
};
