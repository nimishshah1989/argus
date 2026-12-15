import type { Pool } from 'pg';
import type { PgBoss } from 'pg-boss';
import { pmAdvancePayloadSchema } from '@uptimo/shared';
import { logFailures, type JobRole } from '../../kernel/index.js';
import { PM_ADVANCE_QUEUE, runPmAdvance } from './advance.js';

/** 00:10 UTC, after `pm.generate` (00:05): each plant's own day decides what is due. */
export const PM_ADVANCE_CRON = '10 0 * * *';

export interface PmAdvanceJobDeps {
  pool: Pool;
  now?: () => Date;
}

/**
 * The `pm.advance` queue for every role and, unless the role is `api`, the worker and its daily UTC schedule. The
 * payload is tenant-agnostic: the worker fans out over the customers. A missed night is one run of the current
 * state, not one per night.
 */
export async function startPmAdvanceJobs(
  boss: PgBoss,
  deps: PmAdvanceJobDeps,
  role: JobRole,
): Promise<void> {
  if (!(await boss.getQueue(PM_ADVANCE_QUEUE)))
    await boss.createQueue(PM_ADVANCE_QUEUE, {
      policy: 'standard',
      retryLimit: 1,
      retryDelay: 60,
      expireInSeconds: 600,
    });
  if (role === 'api') return;
  const now = deps.now ?? (() => new Date());
  await boss.work(
    PM_ADVANCE_QUEUE,
    { batchSize: 1, pollingIntervalSeconds: 30 },
    logFailures(PM_ADVANCE_QUEUE, async ([job]) => {
      if (!job) return;
      pmAdvancePayloadSchema.parse(job.data);
      const summary = await runPmAdvance(deps.pool, { now: now(), boss });
      console.log(JSON.stringify({ job: PM_ADVANCE_QUEUE, ...summary }));
      return summary;
    }),
  );
  await boss.schedule(
    PM_ADVANCE_QUEUE,
    PM_ADVANCE_CRON,
    { v: 1 },
    { tz: 'UTC', singletonKey: 'all', missed: 'once' },
  );
}
