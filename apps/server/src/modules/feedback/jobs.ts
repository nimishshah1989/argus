import type { Pool } from 'pg';
import type { PgBoss } from 'pg-boss';
import { logFailures, type JobRole } from '../../kernel/index.js';
import type { FeedbackConfig } from './config.js';
import { sendDueReports } from './sender.js';

export const FEEDBACK_SEND_QUEUE = 'feedback.send';
/** Every two minutes: a report should reach the team soon after it is sent, and retries wait longer on their own. */
export const FEEDBACK_SEND_CRON = '*/2 * * * *';

export interface FeedbackJobDeps {
  pool: Pool;
  config: FeedbackConfig;
  now?: () => Date;
}

/** The send queue for every role and, unless the role is `api`, its worker and schedule. */
export async function startFeedbackJobs(
  boss: PgBoss,
  deps: FeedbackJobDeps,
  role: JobRole,
): Promise<void> {
  if (!(await boss.getQueue(FEEDBACK_SEND_QUEUE)))
    await boss.createQueue(FEEDBACK_SEND_QUEUE, {
      policy: 'singleton',
      retryLimit: 0,
      expireInSeconds: 600,
    });
  if (role === 'api') return;
  const now = deps.now ?? (() => new Date());
  await boss.work(
    FEEDBACK_SEND_QUEUE,
    { batchSize: 1, pollingIntervalSeconds: 30 },
    logFailures(FEEDBACK_SEND_QUEUE, async ([job]) => {
      if (!job) return;
      const summary = await sendDueReports({ pool: deps.pool, config: deps.config, now: now() });
      if (summary.sent + summary.failed + summary.held > 0)
        console.log(JSON.stringify({ job: FEEDBACK_SEND_QUEUE, ...summary }));
      return summary;
    }),
  );
  await boss.schedule(FEEDBACK_SEND_QUEUE, FEEDBACK_SEND_CRON, {}, { tz: 'UTC' });
}
