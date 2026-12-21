import type { Pool, PoolClient } from 'pg';
import { withTenant } from '@uptimo/db';
import { audit } from '../modules/ops/index.js';
import { datedPmPlan, machineIdsByCode, retirePmPlansExcept } from '../modules/plant/seed.js';
import {
  cancelImportedDate,
  heldDates,
  importOccurrence,
  markImportedDone,
  moveImportedDate,
  restoreImportedDate,
  setImportedFacts,
  type PmSheetFacts,
} from '../modules/pm/seed.js';
import type { PmDatesPlan, PmMachinePlan, PmVisit } from './pm-dates.js';
import { planMachineReplace, replaceLine } from './pm-dates-replace.js';

/** `replace` (ADR 0249): future dates nobody has acted on are moved, added or removed to match the file. */
export interface PmDatesOptions {
  apply: boolean;
  replace?: { today: string };
}

export interface PmDatesResult {
  apply: boolean;
  replace: boolean;
  machinesInFile: number;
  unknownMachines: string[];
  plansAdded: number;
  plansKept: number;
  oldPlansRetired: number;
  visitsAdded: number;
  visitsDone: number;
  visitsMissed: number;
  visitsHeld: number;
  /** Replace mode only. */
  visitsMoved: number;
  /** Replace mode: stored missed dates the file now marks done. */
  visitsNowDone: number;
  visitsRestored: number;
  visitsRemoved: number;
  visitsKeptActedOn: number;
  /** Dates already held whose Target date, Machine shift or Routine the file changed (ADR 0099). */
  visitsDetailsSet: number;
  /** Replace mode: one line per machine that changes (codes and days only). */
  diff: string[];
}

const factsOf = (visit: PmVisit): PmSheetFacts => ({
  targetOn: visit.targetOn ?? null,
  machineShift: visit.machineShift === true,
  routine: visit.routine === true,
});

interface Tx {
  client: PoolClient;
  tenantId: string;
  replace?: { today: string };
}

async function addVisits(
  { client, tenantId }: Tx,
  ids: { planId: string; machineId: string },
  visits: readonly PmVisit[],
  result: PmDatesResult,
): Promise<void> {
  for (const visit of visits) {
    const added = await importOccurrence(client, tenantId, {
      ...ids,
      plannedOn: visit.plannedOn,
      source: visit.source,
      state: visit.state,
      doneOn: visit.doneOn,
      ...factsOf(visit),
    });
    if (!added) result.visitsHeld += 1;
    else {
      result.visitsAdded += 1;
      if (visit.state === 'done') result.visitsDone += 1;
      if (visit.state === 'missed') result.visitsMissed += 1;
    }
  }
}

/** Replace mode for one machine's future dates (`pm-dates-replace.ts`); records the diff line. */
async function replaceFuture(
  tx: Tx,
  ids: { planId: string; machineId: string; code: string },
  future: readonly PmVisit[],
  result: PmDatesResult,
): Promise<void> {
  const { client } = tx;
  const today = tx.replace!.today;
  const change = planMachineReplace(await heldDates(client, ids.machineId, today), future, today);
  for (const move of change.move)
    await moveImportedDate(client, move.id, { plannedOn: move.to, source: move.source });
  for (const back of change.restore) await restoreImportedDate(client, back.id, back.source);
  for (const gone of change.cancel) await cancelImportedDate(client, gone.id);
  const byDay = new Map(future.map((visit) => [visit.plannedOn, visit]));
  const adds = change.add.map((a): PmVisit => ({
    ...byDay.get(a.plannedOn)!,
    ...a,
    doneOn: null,
    state: 'proposed',
  }));
  await addVisits(tx, ids, adds, result);
  result.visitsMoved += change.move.length;
  result.visitsRestored += change.restore.length;
  result.visitsRemoved += change.cancel.length;
  result.visitsKeptActedOn += change.keptActedOn.length;
  const line = replaceLine(ids.code, change);
  if (line) result.diff.push(line);
}

/** Brings the sheet facts of every date the file holds up to the file's (ADR 0099), after any add or move. */
async function setFacts(
  { client }: Tx,
  ids: { planId: string; machineId: string },
  visits: readonly PmVisit[],
  result: PmDatesResult,
): Promise<void> {
  for (const visit of visits) {
    const input = {
      ...ids,
      plannedOn: visit.plannedOn,
      ...factsOf(visit),
    };
    if (await setImportedFacts(client, input)) result.visitsDetailsSet += 1;
  }
}

/**
 * Writes one machine's plan and its visits into `result`. Add-only: a day the plan already holds is left as it is.
 * With `replace`, dates before today stay add-only and the future is made to match the file.
 */
async function writeMachine(
  tx: Tx,
  machine: { id: string; code: string },
  plan: PmMachinePlan,
  result: PmDatesResult,
): Promise<string> {
  const { replace } = tx;
  const { id, added } = await datedPmPlan(tx.client, tx.tenantId, {
    machineId: machine.id,
    intervalDays: plan.intervalDays,
    lastDoneOn: plan.lastDoneOn,
  });
  if (added) result.plansAdded += 1;
  else result.plansKept += 1;
  const ids = { planId: id, machineId: machine.id };
  if (!replace) {
    await addVisits(tx, ids, plan.visits, result);
    await setFacts(tx, ids, plan.visits, result);
    return id;
  }
  const isFuture = (visit: PmVisit): boolean => visit.plannedOn >= replace.today;
  const past = plan.visits.filter((visit) => !isFuture(visit));
  await addVisits(tx, ids, past, result);
  for (const visit of past) {
    if (visit.doneOn === null) continue;
    const input = { machineId: machine.id, plannedOn: visit.plannedOn, doneOn: visit.doneOn };
    if (await markImportedDone(tx.client, input)) result.visitsNowDone += 1;
  }
  await replaceFuture(tx, { ...ids, code: machine.code }, plan.visits.filter(isFuture), result);
  await setFacts(tx, ids, plan.visits, result);
  return id;
}

/** Switches off every active plan this load did not write, and records the load in the audit trail. */
async function retireAndRecord(
  { client, tenantId }: Tx,
  planIds: readonly string[],
  mapped: PmDatesPlan,
  result: PmDatesResult,
): Promise<void> {
  result.oldPlansRetired = await retirePmPlansExcept(client, planIds);
  await audit.record(client, {
    tenantId,
    loginId: null,
    action: 'pm_plan.load_dates',
    entity: 'pm_plan',
    before: { activeOldPlans: result.oldPlansRetired },
    after: {
      plansAdded: result.plansAdded,
      visitsAdded: result.visitsAdded,
      visitsDone: result.visitsDone,
      visitsMissed: result.visitsMissed,
      visitsMoved: result.visitsMoved,
      visitsNowDone: result.visitsNowDone,
      visitsRestored: result.visitsRestored,
      visitsRemoved: result.visitsRemoved,
      visitsKeptActedOn: result.visitsKeptActedOn,
      visitsDetailsSet: result.visitsDetailsSet,
      skipped: mapped.skipped,
    },
  });
}

const emptyResult = (apply: boolean, replace: boolean, machines: number): PmDatesResult => ({
  apply,
  replace,
  machinesInFile: machines,
  unknownMachines: [],
  plansAdded: 0,
  plansKept: 0,
  oldPlansRetired: 0,
  visitsAdded: 0,
  visitsDone: 0,
  visitsMissed: 0,
  visitsHeld: 0,
  visitsMoved: 0,
  visitsNowDone: 0,
  visitsRestored: 0,
  visitsRemoved: 0,
  visitsKeptActedOn: 0,
  visitsDetailsSet: 0,
  diff: [],
});

/**
 * Writes `mapPmDates`' plans (`pnpm pm:dates`): one plan per machine with its dated visits, then switches off every
 * other active plan of the plant so the old generator stops raising from them (ADR 0095 point 9). Add-only for the
 * visits, so a second run adds nothing, unless `replace` (ADR 0249). Without `apply` everything rolls back.
 */
export async function loadPmDates(
  pool: Pool,
  tenantId: string,
  mapped: PmDatesPlan,
  options: PmDatesOptions,
): Promise<PmDatesResult> {
  const result = emptyResult(options.apply, options.replace !== undefined, mapped.plans.length);
  const rollback = new Error('dry run');
  try {
    await withTenant(pool, tenantId, async (client) => {
      const ids = await machineIdsByCode(
        client,
        mapped.plans.map((p) => p.machine),
      );
      const planIds: string[] = [];
      for (const plan of mapped.plans) {
        const machineId = ids.get(plan.machine.toUpperCase());
        if (machineId)
          planIds.push(
            await writeMachine(
              { client, tenantId, replace: options.replace },
              { id: machineId, code: plan.machine },
              plan,
              result,
            ),
          );
        else result.unknownMachines.push(plan.machine);
      }
      await retireAndRecord({ client, tenantId }, planIds, mapped, result);
      if (!options.apply) throw rollback;
    });
  } catch (error) {
    if (error !== rollback) throw error;
  }
  return result;
}

export function pmDatesLines(result: PmDatesResult, mapped: PmDatesPlan): string[] {
  const s = mapped.skipped;
  return [
    `machines in the file ${result.machinesInFile}; unknown here ${result.unknownMachines.length}${
      result.unknownMachines.length ? ` (${result.unknownMachines.join(', ')})` : ''
    }`,
    `plans: added ${result.plansAdded}; already loaded ${result.plansKept}; old plans switched off ${result.oldPlansRetired}`,
    `visits: added ${result.visitsAdded} (done ${result.visitsDone}, missed ${result.visitsMissed}); already held ${result.visitsHeld}; details set ${result.visitsDetailsSet}`,
    ...(result.replace
      ? [
          `replace: moved ${result.visitsMoved}; missed now done ${result.visitsNowDone}; restored ${result.visitsRestored}; removed ${result.visitsRemoved}; kept (acted on, not in file) ${result.visitsKeptActedOn}`,
          ...result.diff,
        ]
      : []),
    `rows not loaded: past and not done ${s.pastNotDone}; bad date ${s.badDate}; same day twice ${s.duplicate}; no machine ${s.noMachine}`,
    result.apply ? 'APPLIED.' : 'DRY RUN: nothing written. Add --apply to write.',
  ];
}
