import type { Pool, PoolClient } from 'pg';
import type { PgBoss } from 'pg-boss';
import { pmNoticeDue, pmOverdue } from '@uptimo/domain/pm-lifecycle';
import { addDays } from '@uptimo/shared';
import { assertClockNearDatabase, withTenant } from '../../kernel/index.js';
import { jobTenantIds } from '../identity/index.js';
import { audit } from '../ops/index.js';
import { lockPmSchedule, pmTicketFacts } from '../tickets/index.js';
import { isRefusal, movePm, PM_ENTITY, pmEnv, SYSTEM, toleranceOf, type PmEnv } from './core.js';
import { tellProductionNotice, tellUnconfirmed } from './notices.js';
import { openOccurrencesThrough, type OccurrenceRow } from './repo/occurrences.js';
import { startPm } from './start.js';
import { settleWithTicket } from './ticket-listener.js';
import { pmContext, type PmContext } from './view.js';

export const PM_ADVANCE_QUEUE = 'pm.advance';

export interface PmAdvanceOptions {
  now: Date;
  /** Null records the notices without queueing their sends (a test does this). */
  boss: PgBoss | null;
  /** One customer only; the default fans out over `jobTenantIds()` like `pm.generate`. */
  tenantId?: string;
  /** Only a test with a fake clock passes this. */
  allowFakeClock?: boolean;
}

export interface PmAdvanceResult {
  tenants: number;
  /** Dates a closed job made done, which the close itself had not (its listener failed). */
  settled: number;
  missed: number;
  notified: number;
  raised: number;
  unconfirmed: number;
}

type Counts = Omit<PmAdvanceResult, 'tenants'>;
const zero = (): Counts => ({ settled: 0, missed: 0, notified: 0, raised: 0, unconfirmed: 0 });

/**
 * Whether a job was already raised for this date since it last came to this planned day. The table has no column
 * for it, so the audit trail answers: a job a person cancelled is not raised again night after night; a person
 * starts it again by hand, moves the date or cancels it. A date moved away and back is asked from the start, so a
 * start from before the move does not count.
 */
async function startedBefore(client: PoolClient, env: PmEnv, occ: OccurrenceRow): Promise<boolean> {
  const trail = await audit.trail(client, {
    tenantId: env.tenantId,
    entity: PM_ENTITY,
    entityId: occ.id,
  });
  const day = (values: unknown): unknown => (values as { plannedOn?: unknown } | null)?.plannedOn;
  let started = false;
  for (const row of trail) {
    if (row.action === `${PM_ENTITY}.start`) started = day(row.after) === occ.plannedOn;
    else if (row.before && day(row.before) !== undefined && day(row.before) !== day(row.after))
      started = false;
  }
  return started;
}

/** A date with a job: done when the job closed, given back when it was cancelled, otherwise left to the job. */
async function settle(
  env: PmEnv,
  occ: OccurrenceRow,
  counts: Counts,
): Promise<OccurrenceRow | null> {
  const ticketId = occ.ticketId as string;
  const ticket = (await pmTicketFacts(env.client, env.tenantId, [ticketId])).get(ticketId);
  const settled = await settleWithTicket(env.client, env, occ, ticket);
  if (settled === 'done') counts.settled += 1;
  return settled === 'released' ? { ...occ, ticketId: null } : null;
}

/** What one run knows about the dates it walks: their machines and plans, and the counts it reports. */
interface Run {
  env: PmEnv;
  context: PmContext;
  counts: Counts;
}

/** The planned day has come: a locked date gets its job, an unconfirmed one a word to the maintenance head. */
async function onItsDay(run: Run, occ: OccurrenceRow): Promise<void> {
  const { env, counts } = run;
  if (occ.plannedOn > env.today) return;
  if (occ.state === 'locked') {
    if (await startedBefore(env.client, env, occ)) return;
    const plan = run.context.plans.get(occ.planId);
    if (!isRefusal(await startPm(env, occ, plan, { byJob: true }))) counts.raised += 1;
    return;
  }
  if (occ.plannedOn !== env.today || occ.state === 'confirmed') return;
  if ((await tellUnconfirmed(env.client, env, occ)) > 0) counts.unconfirmed += 1;
}

/** The notice to production, once the date is inside the notice window; the date as it is afterwards. */
async function notice(run: Run, occ: OccurrenceRow, toleranceDays: number): Promise<OccurrenceRow> {
  const { env } = run;
  if (!pmNoticeDue(occ, env.today, env.noticeDays)) return occ;
  const moved = await movePm(env, occ, 'notify', { toleranceDays });
  if (isRefusal(moved)) return occ;
  const cell = run.context.machines.get(moved.machineId)?.cell ?? null;
  await tellProductionNotice(env.client, env, moved, cell);
  run.counts.notified += 1;
  return moved;
}

/**
 * One date's day, in the order the run promises: missed first, then the notice to production, then the job of a
 * locked date whose day has come, then the word to the maintenance head about a date that reached its day
 * unconfirmed. Each step is a move under the row's lock or a message with its own key, so a second run on the same
 * day does nothing.
 */
async function advanceOne(run: Run, row: OccurrenceRow): Promise<void> {
  const { env, counts } = run;
  const toleranceDays = toleranceOf(run.context.plans.get(row.planId));
  const occ = row.ticketId ? await settle(env, row, counts) : row;
  if (!occ) return;
  if (pmOverdue(occ, env.today, toleranceDays)) {
    if (!isRefusal(await movePm(env, occ, 'miss', { toleranceDays }))) counts.missed += 1;
    return;
  }
  await onItsDay(run, await notice(run, occ, toleranceDays));
}

async function advanceTenant(
  client: PoolClient,
  options: PmAdvanceOptions,
  tenantId: string,
): Promise<Counts> {
  const env = await pmEnv(client, {
    tenantId,
    now: options.now,
    boss: options.boss,
    actor: SYSTEM,
  });
  const counts = zero();
  // Before the rows are locked, in the order every start takes the two: see `startPm`.
  await lockPmSchedule(client, tenantId);
  const rows = await openOccurrencesThrough(client, tenantId, addDays(env.today, env.noticeDays));
  if (rows.length === 0) return counts;
  const context = await pmContext(client, tenantId, rows);
  for (const row of rows) await advanceOne({ env, context, counts }, row);
  return counts;
}

/**
 * The daily `pm.advance` run (ADR 0095): one customer at a time under that customer's row security, with the clock
 * as an argument. It marks missed dates, asks production about dates inside the notice window, raises the job of
 * every locked date whose day has come, and tells the maintenance head about a date that reached its day
 * unconfirmed. Refuses a clock more than 24 hours from the database's unless a test passes the fake clock.
 */
export async function runPmAdvance(
  pool: Pool,
  options: PmAdvanceOptions,
): Promise<PmAdvanceResult> {
  if (!options.allowFakeClock) await assertClockNearDatabase(pool, PM_ADVANCE_QUEUE, options.now);
  const tenantIds = options.tenantId ? [options.tenantId] : await jobTenantIds(pool);
  const result: PmAdvanceResult = { tenants: 0, ...zero() };
  const errors: unknown[] = [];
  for (const tenantId of tenantIds) {
    try {
      const counts = await withTenant(pool, tenantId, (client) =>
        advanceTenant(client, options, tenantId),
      );
      result.tenants += 1;
      for (const key of Object.keys(counts) as (keyof Counts)[]) result[key] += counts[key];
    } catch (error) {
      errors.push(error);
    }
  }
  if (errors.length > 0) throw new AggregateError(errors, `${PM_ADVANCE_QUEUE} failed`);
  return result;
}
