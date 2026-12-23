import type { PgBoss } from 'pg-boss';
import type { Pool } from 'pg';
import { z } from 'zod';
import { logFailures, type JobRole } from '../../kernel/index.js';
import {
  markQueueReady,
  NOTIFY_SEND_QUEUE,
  NOTIFY_SEND_VERSION,
  NOTIFY_URGENT_QUEUE,
  SEND_QUEUE,
  URGENT_QUEUE,
} from './notify.js';
import { processNotification } from './send.js';
import { sweepNotifications } from './sweep.js';

export const NOTIFY_SWEEP_QUEUE = 'notify.sweep';
/** One fetch takes a whole site's round. */
const URGENT_BATCH = 100;
/**
 * Sends at once. Each holds a database connection while the push service answers, and the worker's pool is 10
 * shared with every other job, so this many and no more.
 */
const URGENT_PARALLEL = 5;

const sendJob = z.object({
  v: z.literal(NOTIFY_SEND_VERSION),
  tenantId: z.guid(),
  notificationId: z.guid(),
  attempt: z.number().int().min(0),
});

export interface NotifyJobDeps {
  pool: Pool;
  now?: () => Date;
  pollingIntervalSeconds?: number;
}

/**
 * Creates the `notify.send` and `notify.urgent` queues for every role (callers of `notify` need them) and, unless the
 * role is `api`, the workers (send, the emergency fast lane, and a sweep every five minutes). The retries and their waits are ours (`processNotification` queues each one for when it is due);
 * pg-boss's own two retries only cover a crash or an unexpected error.
 */
export async function startNotifyJobs(
  boss: PgBoss,
  deps: NotifyJobDeps,
  role: JobRole,
): Promise<void> {
  if (!(await boss.getQueue(NOTIFY_SEND_QUEUE)))
    await boss.createQueue(NOTIFY_SEND_QUEUE, SEND_QUEUE);
  markQueueReady(boss);
  if (!(await boss.getQueue(NOTIFY_URGENT_QUEUE)))
    await boss.createQueue(NOTIFY_URGENT_QUEUE, URGENT_QUEUE);
  markQueueReady(boss, NOTIFY_URGENT_QUEUE);
  if (!(await boss.getQueue(NOTIFY_SWEEP_QUEUE)))
    await boss.createQueue(NOTIFY_SWEEP_QUEUE, {
      policy: 'standard',
      retryLimit: 1,
      retryDelay: 60,
      expireInSeconds: 600,
    });
  if (role === 'api') return;
  const now = deps.now ?? (() => new Date());
  await boss.work(
    NOTIFY_SEND_QUEUE,
    { batchSize: 1, pollingIntervalSeconds: deps.pollingIntervalSeconds ?? 2 },
    logFailures(NOTIFY_SEND_QUEUE, async ([job]) => {
      if (!job) return;
      const { tenantId, notificationId } = sendJob.parse(job.data);
      await processNotification(
        { pool: deps.pool, boss, now: now() },
        { tenantId, notificationId },
      );
    }),
  );
  await boss.work(
    NOTIFY_URGENT_QUEUE,
    { batchSize: URGENT_BATCH, pollingIntervalSeconds: 0.5 },
    logFailures(NOTIFY_URGENT_QUEUE, async (jobs) => {
      const at = now();
      await inParallel(jobs, URGENT_PARALLEL, async (job) => {
        const { tenantId, notificationId } = sendJob.parse(job.data);
        await processNotification({ pool: deps.pool, boss, now: at }, { tenantId, notificationId });
      });
    }),
  );
  await boss.work(
    NOTIFY_SWEEP_QUEUE,
    { batchSize: 1, pollingIntervalSeconds: 30 },
    logFailures(NOTIFY_SWEEP_QUEUE, async () => {
      const swept = await sweepNotifications({ pool: deps.pool, boss, now: now() });
      if (swept.requeued + swept.dead > 0)
        console.log(JSON.stringify({ job: NOTIFY_SWEEP_QUEUE, ...swept }));
    }),
  );
  await boss.schedule(NOTIFY_SWEEP_QUEUE, '*/5 * * * *', {}, { tz: 'UTC' });
}

/**
 * Runs `work` over every item, `limit` at a time. Every item is tried even when one fails; the first failure is then
 * thrown, so pg-boss retries the batch (a retried send whose row is no longer pending does nothing).
 */
export async function inParallel<T>(
  items: readonly T[],
  limit: number,
  work: (item: T) => Promise<void>,
): Promise<void> {
  let next = 0;
  const errors: unknown[] = [];
  const lane = async (): Promise<void> => {
    while (next < items.length) {
      const item = items[next++]!;
      await work(item).catch((error: unknown) => void errors.push(error));
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, lane));
  if (errors.length > 0) throw errors[0];
}
