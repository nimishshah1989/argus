import type { PgBoss } from 'pg-boss';
import { BATCH_JOB, EMBED_QUEUE, READ_QUEUE } from './reading-jobs.js';

interface Seen {
  state: 'created' | 'retry' | 'active' | 'completed' | 'cancelled' | 'failed';
  createdOn: Date;
  data: unknown;
}

const ALIVE = new Set<Seen['state']>(['created', 'retry', 'active']);
const manualOf = (data: unknown): string | null => {
  const d = (data ?? {}) as { tenantId?: unknown; documentId?: unknown };
  return typeof d.tenantId === 'string' && typeof d.documentId === 'string'
    ? `${d.tenantId}/${d.documentId}`
    : null;
};

/**
 * The jobs to send again: for each manual, its newest job when that one failed for good and none of its jobs is
 * still waiting or running. Reading and vectors go on where they stopped; the job itself skips a manual that is no
 * longer being read, or that has no row left without a vector.
 */
export function stalledJobs(jobs: readonly Seen[]): unknown[] {
  const newest = new Map<string, Seen>();
  const alive = new Set<string>();
  for (const job of jobs) {
    const key = manualOf(job.data);
    if (key === null) continue;
    if (ALIVE.has(job.state)) alive.add(key);
    const seen = newest.get(key);
    if (!seen || job.createdOn > seen.createdOn) newest.set(key, job);
  }
  return [...newest.entries()]
    .filter(([key, job]) => job.state === 'failed' && !alive.has(key))
    .map(([, job]) => job.data);
}

/**
 * When the worker starts (each release), a reading or vector job that used up its retries is sent again, so a manual
 * never stays half read after a fix ships (1 Jan 2027: the Electrical manual stopped at page 96). One worker runs
 * these queues; two starting at once could each send the same job, which reads the same pages twice, harmlessly.
 */
export async function resumeStalled(boss: PgBoss): Promise<number> {
  let sent = 0;
  for (const name of [READ_QUEUE, EMBED_QUEUE]) {
    const jobs: Seen[] = [];
    // Every job of the queue, a page at a time (findJobs gives the oldest first).
    for (let after: string | undefined; ;) {
      const page = await boss.findJobs(name, { limit: 1_000, ...(after ? { after } : {}) });
      jobs.push(...(page as Seen[]));
      if (page.length < 1_000) break;
      after = page[page.length - 1]!.id;
    }
    for (const data of stalledJobs(jobs)) {
      await boss.send(name, data as object, BATCH_JOB);
      sent += 1;
    }
  }
  if (sent > 0) console.log(JSON.stringify({ job: 'manual.resume', sent }));
  return sent;
}
