import { pmWorkingDayFrom } from '@uptimo/domain';
import { addDays, isPmCheck, pmNextDue, pmToleranceDays } from '@uptimo/shared';
import { tenantInfo } from '../identity/index.js';
import {
  pmPlansForScheduling,
  syncPmTypePlans,
  typedPmPlanIds,
  typedPmPlans,
  type MachineTypedPlan,
  type PmScheduledPlan,
} from '../plant/index.js';
import { auditPm, isDirect, isRefusal, movePm, type PmEnv } from './core.js';
import {
  insertOccurrence,
  lastDoneByMachine,
  machinesWithOpenOccurrence,
  type OccurrenceRow,
} from './repo/occurrences.js';
import { fullPmDays, typeDates, type TypeDates } from './repo/type-dates.js';

/** A plan of a type that is ticked on the spot: it has no dates and no jobs (ADR 0278). */
export const isCheckPlan = (plan: MachineTypedPlan): boolean =>
  isPmCheck({ doneBy: plan.type.doneBy, intervalDays: plan.intervalDays });

type Plan = Pick<PmScheduledPlan, 'intervalDays' | 'lastDoneOn' | 'createdAt'>;
interface Clock {
  today: string;
  timeZone: string;
}

const latest = (days: readonly (string | null | undefined)[]): string | null =>
  days
    .filter((day): day is string => !!day)
    .sort()
    .at(-1) ?? null;

/**
 * The next day of one plan: an interval after its last round, whichever is later of the day it was done and the day it
 * was planned for (a missed or cancelled round is not asked for again), never before today and never on a day off.
 */
export function nextDay(plan: Plan, known: TypeDates | undefined, clock: Clock): string | null {
  const due = pmNextDue({ ...plan, createdAt: plan.createdAt.toISOString() }, clock.timeZone);
  if (due === null || plan.intervalDays === null) return null;
  const after = known?.lastEnded ? addDays(known.lastEnded, plan.intervalDays) : due;
  return pmWorkingDayFrom(latest([due, after, clock.today]) as string);
}

/** The dates of a type that has stopped asking production are agreed and locked, like the ones it makes from now on. */
async function agreeDates(env: PmEnv, dates: readonly OccurrenceRow[]): Promise<void> {
  for (const occ of dates) {
    const agreed = await movePm(env, occ, 'confirm', { toleranceDays: 0 });
    if (!isRefusal(agreed)) await movePm(env, agreed, 'lock', { toleranceDays: 0 });
  }
}

/** One date the planner puts on the calendar, with its audit entry; false where the machine already has that day. */
export async function addDate(
  env: PmEnv,
  date: Omit<Parameters<typeof insertOccurrence>[2], 'source'>,
): Promise<boolean> {
  const created = await insertOccurrence(env.client, env.tenantId, { ...date, source: 'rule' });
  if (!created) return false;
  await auditPm(env.client, env, {
    id: created.id,
    action: 'create',
    before: null,
    after: { state: created.state, plannedOn: created.plannedOn, source: created.source },
  });
  return true;
}

/**
 * The day a bigger PM was last done on each plan's machine, where the plan's type says that one counts as this one too:
 * the full PM, or another job that comes round less often.
 */
async function coveredDays(
  env: PmEnv,
  plans: readonly MachineTypedPlan[],
  typedIds: readonly string[],
): Promise<(plan: MachineTypedPlan) => string | null> {
  const covered = plans.filter((plan) => plan.type.coveredByBigger);
  const machines = [...new Set(covered.map((plan) => plan.machineId))];
  const full = await lastDoneByMachine(env.client, env.tenantId, machines, typedIds);
  return (plan) => {
    if (!plan.type.coveredByBigger) return null;
    const bigger = plans.filter(
      (one) =>
        one.machineId === plan.machineId && (one.intervalDays ?? 0) > (plan.intervalDays ?? 0),
    );
    return latest([full.get(plan.machineId), ...bigger.map((one) => one.lastDoneOn)]);
  };
}

/** A round the bigger PM has just covered moves on to the next one, unless somebody has already moved or taken it. */
async function moveCovered(
  env: PmEnv,
  plan: MachineTypedPlan,
  known: TypeDates | undefined,
  coveredOn: string | null,
): Promise<void> {
  if (coveredOn === null || plan.intervalDays === null) return;
  const newDate = pmWorkingDayFrom(
    latest([addDays(coveredOn, plan.intervalDays), env.today]) as string,
  );
  for (const occ of known?.untouched ?? [])
    if (occ.targetOn === null && occ.plannedOn < newDate)
      await movePm(env, occ, 'move', { toleranceDays: 0, newDate, direct: isDirect(plan) });
}

/**
 * The next date of every full PM whose first day somebody set in the PM setup, once the one before is over. It takes the
 * first working day with no other full PM on it, within the plan's own tolerance; a machine nobody has started is left
 * alone.
 */
async function planFullDates(
  env: PmEnv,
  timeZone: string,
  typedIds: readonly string[],
): Promise<number> {
  const { client, tenantId, today } = env;
  const plans = (await pmPlansForScheduling(client, tenantId)).filter((plan) => plan.startsOn);
  if (plans.length === 0) return 0;
  const machines = plans.map((plan) => plan.machineId);
  const open = await machinesWithOpenOccurrence(client, tenantId, machines, typedIds);
  const known = await typeDates(
    client,
    tenantId,
    plans.map((plan) => plan.id),
  );
  const done = await lastDoneByMachine(client, tenantId, machines, typedIds);
  const taken = await fullPmDays(client, tenantId, typedIds);
  let added = 0;
  for (const plan of plans) {
    if (open.has(plan.machineId)) continue;
    // The round before may stand under the kind's plan, from before this machine had one of its own.
    const lastDoneOn = latest([plan.lastDoneOn, done.get(plan.machineId)]);
    const due = nextDay({ ...plan, lastDoneOn }, known.get(plan.id), { today, timeZone });
    if (due === null) continue;
    const last = addDays(due, pmToleranceDays(plan.intervalDays));
    let plannedOn = due;
    while (taken.has(plannedOn) && plannedOn < last)
      plannedOn = pmWorkingDayFrom(addDays(plannedOn, 1));
    if (taken.has(plannedOn) || plannedOn > last) plannedOn = due;
    taken.add(plannedOn);
    if (await addDate(env, { planId: plan.id, machineId: plan.machineId, plannedOn })) added += 1;
  }
  return added;
}

/**
 * Puts the next date of every machine's other PM types on the calendar (ADR 0278), one per plan, so it can be moved,
 * given people and started like any planned PM; and the next full PM of the machines whose first one was set in the PM
 * setup. A date whose type was switched off, or no longer covers its machine, is withdrawn if nobody has touched it. The
 * caller holds the plant's PM schedule lock. Returns how many were added.
 */
export async function planTypeDates(env: PmEnv): Promise<number> {
  const { client, tenantId, today } = env;
  await syncPmTypePlans(client, tenantId);
  const { time_zone: timeZone } = await tenantInfo(client, tenantId);
  const plans = (await typedPmPlans(client, tenantId)).filter((plan) => !isCheckPlan(plan));
  const live = new Set(plans.map((plan) => plan.id));
  const typedIds = await typedPmPlanIds(client, tenantId);
  const known = await typeDates(client, tenantId, typedIds);
  for (const [planId, dates] of known)
    if (!live.has(planId))
      for (const occ of dates.untouched) await movePm(env, occ, 'cancel', { toleranceDays: 0 });
  const coveredOf = await coveredDays(env, plans, typedIds);
  let added = await planFullDates(env, timeZone, typedIds);
  for (const plan of plans) {
    const dates = known.get(plan.id);
    if (isDirect(plan)) await agreeDates(env, dates?.unagreed ?? []);
    const coveredOn = coveredOf(plan);
    if (dates?.open) {
      await moveCovered(env, plan, dates, coveredOn);
      continue;
    }
    const lastDoneOn = latest([plan.lastDoneOn, coveredOn]);
    const plannedOn = nextDay({ ...plan, lastDoneOn }, dates, { today, timeZone });
    if (plannedOn === null) continue;
    const { id: planId, machineId } = plan;
    if (await addDate(env, { planId, machineId, plannedOn, agreed: isDirect(plan) })) added += 1;
  }
  return added;
}
