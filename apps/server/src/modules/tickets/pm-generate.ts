import type { Pool, PoolClient } from 'pg';
import { withTenant } from '@uptimo/db';
import { jobTenantIds, tenantInfo } from '../identity/index.js';
import { pmPlansForScheduling } from '../plant/index.js';
import { pmDue } from './pm-due.js';
import { raisePlannedTicket } from './planned.js';
import { latestPmReadings, lockPmSchedule, openPmMachineIds } from './repo/pm.js';

const DAY = 86_400_000;
/** A job whose clock is further than this from the database's refuses to run: a wrong clock raises the wrong jobs. */
const MAX_CLOCK_SKEW_MS = DAY;

/**
 * The machines among `machineIds` that something else schedules (ADR 0095): a machine with an open planned PM date is
 * raised from that date by `pm.advance`, so this job leaves it alone. Tickets may not call the PM module, so the
 * answer is passed in where the job is registered.
 */
export type PmScheduledElsewhere = (
  client: PoolClient,
  tenantId: string,
  machineIds: readonly string[],
) => Promise<Set<string>>;

export interface PmGenerateOptions {
  now: Date;
  /** One customer only; the default fans out over `jobTenantIds()` like the retention jobs. */
  tenantId?: string;
  /** Days ahead of today a plan still raises; the daily job uses 0. */
  horizonDays?: number;
  /** Only a test with a fake clock passes this. */
  allowFakeClock?: boolean;
  /** Left out: every machine with a plan is this job's to raise. */
  scheduledElsewhere?: PmScheduledElsewhere;
}

export interface PmGenerateResult {
  tenants: number;
  raised: number;
}

async function assertClockNearDatabase(pool: Pool, now: Date): Promise<void> {
  const row = (await pool.query('SELECT clock_timestamp() AS t')).rows[0] as { t: Date };
  if (Math.abs(row.t.getTime() - now.getTime()) > MAX_CLOCK_SKEW_MS)
    throw new Error(
      `pm.generate: the clock (${now.toISOString()}) is more than 24 hours from the database's ` +
        `(${row.t.toISOString()}); nothing was changed`,
    );
}

/**
 * One customer's day, under its row security: its effective plans (R3), the machines with a PM job already open,
 * and the measurement baselines (R6). A machine that has an open planned PM date is left out (ADR 0095). A due plan raises 46c's `general`/`pm` ticket with only the merged input
 * (`tenantId, machineId, channel, problem, at`); planned work carries no SLA clock, drift or escalation (R4). The run
 * holds the plant's PM schedule lock, so it and the start of a planned date never raise side by side.
 */
async function generateForTenant(
  client: PoolClient,
  tenantId: string,
  options: PmGenerateOptions,
): Promise<number> {
  const { now, horizonDays = 0 } = options;
  // Before the first read: a planned PM date that starts at the same moment waits here, then finds this run's job.
  await lockPmSchedule(client, tenantId);
  const everyPlan = await pmPlansForScheduling(client, tenantId);
  const elsewhere = options.scheduledElsewhere
    ? await options.scheduledElsewhere(
        client,
        tenantId,
        everyPlan.map((plan) => plan.machineId),
      )
    : new Set<string>();
  const plans = everyPlan.filter((plan) => !elsewhere.has(plan.machineId));
  if (plans.length === 0) return 0;
  const machineIds = plans.map((plan) => plan.machineId);
  const openPm = await openPmMachineIds(client, tenantId, machineIds);
  const baselines = await latestPmReadings(client, tenantId, machineIds);
  const { time_zone: timeZone } = await tenantInfo(client, tenantId);
  const localDay = (at: Date) => at.toLocaleDateString('en-CA', { timeZone });
  const today = localDay(now);
  let raised = 0;
  for (const plan of plans) {
    const decision = pmDue(
      {
        anchorOn: localDay(plan.createdAt),
        lastDoneOn: plan.lastDoneOn,
        intervalDays: plan.intervalDays,
        meterInterval: plan.meterInterval,
        meterTolerance: plan.meterTolerance,
        lastMeterReading: plan.lastMeterReading,
      },
      {
        today,
        horizonDays,
        openPm: openPm.has(plan.machineId),
        baseline: baselines.get(plan.machineId) ?? null,
      },
    );
    if (!decision.due) continue;
    await raisePlannedTicket(client, {
      tenantId,
      machineId: plan.machineId,
      channel: 'pm',
      problem: `PM due: ${plan.title}`,
      at: now,
      scheduledOn: decision.nextDue ?? undefined,
    });
    raised += 1;
  }
  return raised;
}

/**
 * The daily `pm.generate` run: one customer at a time under that customer's row security, taking the clock as an
 * argument, and raising no second job while a PM job is open (so a re-run is a no-op). Refuses a clock more than 24
 * hours from the database's unless a test passes the fake clock.
 */
export async function runPmGenerate(
  pool: Pool,
  options: PmGenerateOptions,
): Promise<PmGenerateResult> {
  if (!options.allowFakeClock) await assertClockNearDatabase(pool, options.now);
  const tenantIds = options.tenantId ? [options.tenantId] : await jobTenantIds(pool);
  const result: PmGenerateResult = { tenants: 0, raised: 0 };
  const errors: unknown[] = [];
  for (const tenantId of tenantIds) {
    try {
      const raised = await withTenant(pool, tenantId, (client) =>
        generateForTenant(client, tenantId, options),
      );
      result.tenants += 1;
      result.raised += raised;
    } catch (error) {
      errors.push(error);
    }
  }
  if (errors.length > 0) throw new AggregateError(errors, 'pm.generate failed');
  return result;
}
