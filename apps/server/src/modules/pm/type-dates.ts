import { pmWorkingDayFrom } from '@uptimo/domain';
import { addDays, isPmCheck, pmNextDue } from '@uptimo/shared';
import { tenantInfo } from '../identity/index.js';
import {
  syncPmTypePlans,
  typedPmPlanIds,
  typedPmPlans,
  type MachineTypedPlan,
} from '../plant/index.js';
import { auditPm, isDirect, isRefusal, movePm, type PmEnv } from './core.js';
import { insertOccurrence, type OccurrenceRow } from './repo/occurrences.js';
import { typeDates, type TypeDates } from './repo/type-dates.js';

/** A plan of a type that is ticked on the spot: it has no dates and no jobs (ADR 0278). */
export const isCheckPlan = (plan: MachineTypedPlan): boolean =>
  isPmCheck({ doneBy: plan.type.doneBy, intervalDays: plan.intervalDays });

/**
 * The next day of one plan: an interval after its last round, whichever is later of the day it was done and the day it
 * was planned for (a missed or cancelled round is not asked for again), never before today and never on a day off.
 */
function nextDay(
  plan: MachineTypedPlan,
  known: TypeDates | undefined,
  env: { today: string; timeZone: string },
): string | null {
  const due = pmNextDue({ ...plan, createdAt: plan.createdAt.toISOString() }, env.timeZone);
  if (due === null || plan.intervalDays === null) return null;
  const after = known?.lastEnded ? addDays(known.lastEnded, plan.intervalDays) : due;
  const day = [due, after, env.today].sort().at(-1) as string;
  return pmWorkingDayFrom(day);
}

/** The dates of a type that has stopped asking production are agreed and locked, like the ones it makes from now on. */
async function agreeDates(env: PmEnv, dates: readonly OccurrenceRow[]): Promise<void> {
  for (const occ of dates) {
    const agreed = await movePm(env, occ, 'confirm', { toleranceDays: 0 });
    if (!isRefusal(agreed)) await movePm(env, agreed, 'lock', { toleranceDays: 0 });
  }
}

/**
 * Puts the next date of every machine's other PM types on the calendar (ADR 0278), one per plan, so it can be moved,
 * given people and started like any planned PM. A date whose type was switched off, or no longer covers its machine, is
 * withdrawn if nobody has touched it. The caller holds the plant's PM schedule lock. Returns how many were added.
 */
export async function planTypeDates(env: PmEnv): Promise<number> {
  await syncPmTypePlans(env.client, env.tenantId);
  const { time_zone: timeZone } = await tenantInfo(env.client, env.tenantId);
  const plans = (await typedPmPlans(env.client, env.tenantId)).filter((plan) => !isCheckPlan(plan));
  const live = new Set(plans.map((plan) => plan.id));
  const known = await typeDates(
    env.client,
    env.tenantId,
    await typedPmPlanIds(env.client, env.tenantId),
  );
  for (const [planId, dates] of known)
    if (!live.has(planId))
      for (const occ of dates.untouched) await movePm(env, occ, 'cancel', { toleranceDays: 0 });
  let added = 0;
  for (const plan of plans) {
    if (isDirect(plan)) await agreeDates(env, known.get(plan.id)?.unagreed ?? []);
    if (known.get(plan.id)?.open) continue;
    const plannedOn = nextDay(plan, known.get(plan.id), { today: env.today, timeZone });
    if (plannedOn === null) continue;
    const { id: planId, machineId } = plan;
    const date = { planId, machineId, plannedOn, source: 'rule' as const, agreed: isDirect(plan) };
    const created = await insertOccurrence(env.client, env.tenantId, date);
    if (!created) continue;
    added += 1;
    await auditPm(env.client, env, {
      id: created.id,
      action: 'create',
      before: null,
      after: { state: created.state, plannedOn: created.plannedOn, source: created.source },
    });
  }
  return added;
}
