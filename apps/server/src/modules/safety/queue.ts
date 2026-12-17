import type { PoolClient } from 'pg';
import type { PgBoss } from 'pg-boss';
import { jobDb } from '../../kernel/index.js';

/** The later rounds of an emergency (ADR 0185): one job per round, booked for when it is due. */
export const EMERGENCY_ROUND_QUEUE = 'emergency.round';
export const EMERGENCY_ROUND_OPTIONS = {
  policy: 'standard',
  retryLimit: 3,
  retryDelay: 5,
  expireInSeconds: 60,
} as const;

export interface RoundJob {
  tenantId: string;
  emergencyId: string;
  round: number;
}

const ready = new WeakSet<PgBoss>();

export function markRoundQueueReady(boss: PgBoss): void {
  ready.add(boss);
}

/** Books one round on the caller's transaction, so it exists only if the press (or the round before) committed. */
export async function scheduleRound(
  tx: PoolClient,
  boss: PgBoss,
  job: RoundJob & { at: Date },
): Promise<void> {
  if (!ready.has(boss)) {
    if (!(await boss.getQueue(EMERGENCY_ROUND_QUEUE)))
      await boss.createQueue(EMERGENCY_ROUND_QUEUE, EMERGENCY_ROUND_OPTIONS);
    ready.add(boss);
  }
  const data: RoundJob = { tenantId: job.tenantId, emergencyId: job.emergencyId, round: job.round };
  await boss.insert(EMERGENCY_ROUND_QUEUE, [{ data, startAfter: job.at }], { db: jobDb(tx) });
}
