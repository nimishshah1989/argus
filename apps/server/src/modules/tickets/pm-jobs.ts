import type { Pool } from 'pg';
import type { PgBoss } from 'pg-boss';
import { pmGeneratePayloadSchema } from '@uptimo/shared';
import { logFailures, type JobRole } from '../../kernel/index.js';
import { runPmGenerate, type PmScheduledElsewhere } from './pm-generate.js';

export const PM_GENERATE_QUEUE = 'pm.generate';

export interface PmJobDeps {
  pool: Pool;
  now?: () => Date;
  /** The PM module's answer to "which machines do planned PM dates schedule" (ADR 0095). */
  scheduledElsewhere?: PmScheduledElsewhere;
}

/**
 * The `pm.generate` queue for every role and, unless the role is `api`, its worker; its nightly schedule is removed (ADR 0096). The
 * payload is tenant-agnostic (like retention's): the worker fans out over the customers. No boot enqueue: a plan is
 * not due at creation, and a missed night is one run of the current state, not one per night.
 */
export async function startPmJobs(boss: PgBoss, deps: PmJobDeps, role: JobRole): Promise<void> {
  if (!(await boss.getQueue(PM_GENERATE_QUEUE)))
    await boss.createQueue(PM_GENERATE_QUEUE, {
      policy: 'standard',
      retryLimit: 1,
      retryDelay: 60,
      expireInSeconds: 600,
    });
  if (role === 'api') return;
  const now = deps.now ?? (() => new Date());
  await boss.work(
    PM_GENERATE_QUEUE,
    { batchSize: 1, pollingIntervalSeconds: 30 },
    logFailures(PM_GENERATE_QUEUE, async ([job]) => {
      if (!job) return;
      const payload = pmGeneratePayloadSchema.parse(job.data);
      const summary = await runPmGenerate(deps.pool, {
        now: now(),
        horizonDays: payload.horizonDays,
        scheduledElsewhere: deps.scheduledElsewhere,
      });
      console.log(JSON.stringify({ job: PM_GENERATE_QUEUE, ...summary }));
      return summary;
    }),
  );
  // ADR 0096 (Bhaven PM7): the nightly run raised a WR job for every plan with no open planned date. Planned dates
  // are the only source of PM work now, so its schedule is taken off; the queue stays for a run by hand.
  await boss.unschedule(PM_GENERATE_QUEUE);
}
