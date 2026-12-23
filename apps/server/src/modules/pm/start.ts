import { refuse, type Refusal } from '../../kernel/index.js';
import type { PmPlan } from '../plant/index.js';
import { openPmTicketIds, PlannedRaiseError, raisePlannedTicket } from '../tickets/index.js';
import { moveRefusal, movePm, toleranceOf, type PmEnv } from './core.js';
import { ticketsWithDate, type OccurrenceRow } from './repo/occurrences.js';

/**
 * A PM job already open on the machine that no planned date holds: one `pm.generate` or a reschedule raised before
 * the machine had this date. The date takes it over, so a machine never has two PM jobs open for one PM.
 */
async function openJobWithoutDate(env: PmEnv, machineId: string): Promise<string | null> {
  const open = await openPmTicketIds(env.client, env.tenantId, machineId);
  const held = await ticketsWithDate(env.client, env.tenantId, open);
  return open.find((id) => !held.has(id)) ?? null;
}

/**
 * Starts a planned PM: links its job on the date, in the caller's transaction. The job is the PM job already open on
 * the machine when no date holds it, and otherwise a new one raised through the tickets module (`pm` channel,
 * scheduled on the planned day). The daily run starts a locked date on its day; a maintenance person may start a
 * confirmed or locked one by hand, and a confirmed one is locked by the start. The rule is asked before the job is
 * raised, so a refusal has raised nothing. The caller holds the plant's PM schedule lock (`lockPmSchedule`), taken
 * before the date's row, so `pm.generate` cannot raise a job for the machine between the look and the raise.
 */
export async function startPm(
  env: PmEnv,
  occ: OccurrenceRow,
  plan: PmPlan | undefined,
  options: { byJob: boolean; reason?: string },
): Promise<OccurrenceRow | Refusal> {
  const extra = {
    toleranceDays: toleranceOf(plan),
    byJob: options.byJob,
    reason: options.reason,
  };
  const refusal = moveRefusal(env, occ, 'start', { ...extra, ticketId: 'pending' });
  if (refusal) return refusal;
  // A job no date holds is the full PM's: a date of another type raises its own (ADR 0278).
  const open = plan?.type ? null : await openJobWithoutDate(env, occ.machineId);
  if (open) return movePm(env, occ, 'start', { ...extra, ticketId: open });
  try {
    const ticket = await raisePlannedTicket(env.client, {
      tenantId: env.tenantId,
      machineId: occ.machineId,
      channel: 'pm',
      problem: `PM due: ${plan?.title ?? 'Preventive maintenance'}`,
      at: env.now,
      scheduledOn: occ.plannedOn,
      raisedLoginId: env.actor.loginId,
      reportedByPersonId: env.actor.personId,
    });
    return await movePm(env, occ, 'start', { ...extra, ticketId: ticket.id });
  } catch (error) {
    // Thrown before anything is written: the machine is gone or scrapped, so the date has no job to raise.
    if (error instanceof PlannedRaiseError) return refuse(409, 'conflict', error.message);
    throw error;
  }
}
