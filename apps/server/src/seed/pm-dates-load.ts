import type { Pool, PoolClient } from 'pg';
import { withTenant } from '@uptimo/db';
import { audit } from '../modules/ops/index.js';
import { datedPmPlan, machineIdsByCode, retirePmPlansExcept } from '../modules/plant/seed.js';
import { importOccurrence } from '../modules/pm/seed.js';
import type { PmDatesPlan, PmMachinePlan } from './pm-dates.js';

export interface PmDatesResult {
  apply: boolean;
  machinesInFile: number;
  unknownMachines: string[];
  plansAdded: number;
  plansKept: number;
  oldPlansRetired: number;
  visitsAdded: number;
  visitsDone: number;
  visitsMissed: number;
  visitsHeld: number;
}

interface Tx {
  client: PoolClient;
  tenantId: string;
}

/** Writes one machine's plan and its visits into `result`; a day the plan already holds is left as it is. */
async function writeMachine(
  { client, tenantId }: Tx,
  machineId: string,
  plan: PmMachinePlan,
  result: PmDatesResult,
): Promise<string> {
  const { id, added } = await datedPmPlan(client, tenantId, {
    machineId,
    intervalDays: plan.intervalDays,
    lastDoneOn: plan.lastDoneOn,
  });
  if (added) result.plansAdded += 1;
  else result.plansKept += 1;
  for (const visit of plan.visits) {
    const added = await importOccurrence(client, tenantId, {
      planId: id,
      machineId,
      plannedOn: visit.plannedOn,
      source: visit.source,
      state: visit.state,
      doneOn: visit.doneOn,
    });
    if (!added) result.visitsHeld += 1;
    else {
      result.visitsAdded += 1;
      if (visit.state === 'done') result.visitsDone += 1;
      if (visit.state === 'missed') result.visitsMissed += 1;
    }
  }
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
      skipped: mapped.skipped,
    },
  });
}

const emptyResult = (apply: boolean, machines: number): PmDatesResult => ({
  apply,
  machinesInFile: machines,
  unknownMachines: [],
  plansAdded: 0,
  plansKept: 0,
  oldPlansRetired: 0,
  visitsAdded: 0,
  visitsDone: 0,
  visitsMissed: 0,
  visitsHeld: 0,
});

/**
 * Writes `mapPmDates`' plans (`pnpm pm:dates`): one plan per machine with its dated visits, then switches off every
 * other active plan of the plant so the old generator stops raising from them (ADR 0095 point 9). Add-only for the
 * visits, so a second run adds nothing. Without `apply` everything rolls back.
 */
export async function loadPmDates(
  pool: Pool,
  tenantId: string,
  mapped: PmDatesPlan,
  options: { apply: boolean },
): Promise<PmDatesResult> {
  const result = emptyResult(options.apply, mapped.plans.length);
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
          planIds.push(await writeMachine({ client, tenantId }, machineId, plan, result));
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
    `visits: added ${result.visitsAdded} (done ${result.visitsDone}, missed ${result.visitsMissed}); already held ${result.visitsHeld}`,
    `rows not loaded: past and not done ${s.pastNotDone}; bad date ${s.badDate}; same day twice ${s.duplicate}; no machine ${s.noMachine}`,
    result.apply ? 'APPLIED.' : 'DRY RUN: nothing written. Add --apply to write.',
  ];
}
