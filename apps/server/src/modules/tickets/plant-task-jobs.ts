import type { Pool } from 'pg';
import type { PgBoss } from 'pg-boss';
import {
  assertClockNearDatabase,
  logFailures,
  withTenant,
  type JobRole,
} from '../../kernel/index.js';
import { jobTenantIds } from '../identity/index.js';
import { raiseDueTasks } from './plant-tasks.js';

/**
 * The nightly `tasks.raise` job (ADR 0450): for every plant, each repeating task's days up to the plant's today are
 * raised as their own tickets. A second run the same day raises nothing (one ticket per series and day).
 */
export const TASKS_RAISE_QUEUE = 'tasks.raise';
/** 00:20 UTC is 05:50 in India: before the first shift, after the night's other jobs. */
export const TASKS_RAISE_CRON = '20 0 * * *';

export interface TaskRaiseDeps {
  pool: Pool;
  now: Date;
  tenantId?: string;
  allowFakeClock?: boolean;
}

export async function runTasksRaise(
  deps: TaskRaiseDeps,
): Promise<{ tenants: number; raised: number }> {
  if (!deps.allowFakeClock) await assertClockNearDatabase(deps.pool, TASKS_RAISE_QUEUE, deps.now);
  const tenantIds = deps.tenantId ? [deps.tenantId] : await jobTenantIds(deps.pool);
  const result = { tenants: 0, raised: 0 };
  const errors: unknown[] = [];
  for (const tenantId of tenantIds) {
    try {
      result.raised += await withTenant(deps.pool, tenantId, (client) =>
        raiseDueTasks(client, tenantId, deps.now),
      );
      result.tenants += 1;
    } catch (error) {
      errors.push(error);
    }
  }
  if (errors.length > 0) throw new AggregateError(errors, `${TASKS_RAISE_QUEUE} failed`);
  return result;
}

/** The queue for every role and, unless the role is `api`, the worker and the daily schedule. */
export async function startPlantTaskJobs(
  boss: PgBoss,
  deps: { pool: Pool; now?: () => Date },
  role: JobRole,
): Promise<void> {
  if (!(await boss.getQueue(TASKS_RAISE_QUEUE)))
    await boss.createQueue(TASKS_RAISE_QUEUE, {
      policy: 'standard',
      retryLimit: 1,
      retryDelay: 60,
      expireInSeconds: 600,
    });
  if (role === 'api') return;
  const now = deps.now ?? (() => new Date());
  await boss.work(
    TASKS_RAISE_QUEUE,
    { batchSize: 1, pollingIntervalSeconds: 30 },
    logFailures(TASKS_RAISE_QUEUE, async () => {
      const summary = await runTasksRaise({ pool: deps.pool, now: now() });
      console.log(JSON.stringify({ job: TASKS_RAISE_QUEUE, ...summary }));
    }),
  );
  await boss.schedule(TASKS_RAISE_QUEUE, TASKS_RAISE_CRON, {}, { tz: 'UTC' });
}
