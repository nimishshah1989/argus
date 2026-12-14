import { refuse, type Refusal } from '../../kernel/index.js';
import type { PmPlan } from '../plant/index.js';
import { PlannedRaiseError, raisePlannedTicket } from '../tickets/index.js';
import { moveRefusal, movePm, toleranceOf, type PmEnv } from './core.js';
import type { OccurrenceRow } from './repo/occurrences.js';

/**
 * Starts a planned PM: raises its job through the tickets module (`pm` channel, scheduled on the planned day) and
 * links it on the date, in the caller's transaction. The daily run starts a locked date on its day; a maintenance
 * person may start a confirmed or locked one by hand, and a confirmed one is locked by the start. The rule is asked
 * before the job is raised, so a refusal has raised nothing.
 */
export async function startPm(
  env: PmEnv,
  occ: OccurrenceRow,
  plan: PmPlan | undefined,
  options: { byJob: boolean; reason?: string },
): Promise<OccurrenceRow | Refusal> {
  const extra = { toleranceDays: toleranceOf(plan), byJob: options.byJob, reason: options.reason };
  const refusal = moveRefusal(env, occ, 'start', { ...extra, ticketId: 'pending' });
  if (refusal) return refusal;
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
