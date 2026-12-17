import type { Pool } from 'pg';
import type { PgBoss } from 'pg-boss';
import { z } from 'zod';
import { logFailures, withTenant, type JobRole } from '../../kernel/index.js';
import {
  EMERGENCY_ROUND_OPTIONS,
  EMERGENCY_ROUND_QUEUE,
  markRoundQueueReady,
  type RoundJob,
} from './queue.js';
import { runRound } from './service.js';

const roundJob = z.object({
  tenantId: z.string().uuid(),
  emergencyId: z.string().uuid(),
  round: z.number().int().min(2).max(100),
});

export interface SafetyJobDeps {
  pool: Pool;
  now?: () => Date;
}

/** Runs one booked round inside the plant's own transaction. */
export async function processRound(
  pool: Pool,
  boss: PgBoss | null,
  job: RoundJob,
  now: Date,
): Promise<'sent' | 'ended' | 'skipped'> {
  return withTenant(pool, job.tenantId, (tx) => runRound(tx, boss, job, now));
}

/**
 * Creates the round queue for every role and, unless the role is `api`, its worker. It polls every second: a round is
 * due 60 s after the last one, and a late round is a person not told.
 */
export async function startSafetyJobs(
  boss: PgBoss,
  deps: SafetyJobDeps,
  role: JobRole,
): Promise<void> {
  if (!(await boss.getQueue(EMERGENCY_ROUND_QUEUE)))
    await boss.createQueue(EMERGENCY_ROUND_QUEUE, EMERGENCY_ROUND_OPTIONS);
  markRoundQueueReady(boss);
  if (role === 'api') return;
  const now = deps.now ?? (() => new Date());
  await boss.work(
    EMERGENCY_ROUND_QUEUE,
    { batchSize: 1, pollingIntervalSeconds: 1 },
    logFailures(EMERGENCY_ROUND_QUEUE, async ([job]) => {
      if (!job) return;
      const data = roundJob.parse(job.data);
      const result = await processRound(deps.pool, boss, data, now());
      console.log(JSON.stringify({ job: EMERGENCY_ROUND_QUEUE, round: data.round, result }));
    }),
  );
}
