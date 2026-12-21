import type { Pool } from 'pg';
import { withTenant } from '../../kernel/index.js';
import { keptVersion } from './served.js';

/** Which kept run a read needs: a plant, a date and the `?years=` choice. */
export interface ColdKey {
  tenantId: string;
  asOf: string;
  years?: string;
}

/** Thrown by a read's compute in the API process: nothing is kept for this date, so the worker must compute it. */
export class ColdFigures extends Error {
  constructor(readonly key: ColdKey) {
    super('figures not kept yet');
  }
}

/**
 * Whether this process may run the engine inside a read. The API (`ROLE=api`) never does: one run is about 15-20 s
 * of CPU on Cosmos, and while it runs no other request is answered (21 Dec 06:15 UTC: six cold figures reads froze
 * Cosmos for 20 s, the emergency check took 22.8 s). A process that also runs the jobs (`ROLE` unset, local and
 * tests) keeps computing in the read, as before.
 */
export const enginesRunInReads = (): boolean => process.env.ROLE !== 'api';

/** How long a cold read waits for the worker's run, and how often it looks. */
export const COLD_WAIT_MS = 45_000;
const LOOK_EVERY_MS = 500;

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Waits, without holding a transaction or the event loop, until the worker has kept a run for the key; true once it
 * has, false after `waitMs`. Each look is one indexed row.
 */
export async function awaitKeptRun(
  pool: Pool,
  key: ColdKey,
  waitMs = COLD_WAIT_MS,
): Promise<boolean> {
  const until = Date.now() + waitMs;
  for (;;) {
    const version = await withTenant(pool, key.tenantId, (tx) => keptVersion(tx, key));
    if (version !== null) return true;
    if (Date.now() >= until) return false;
    await pause(LOOK_EVERY_MS);
  }
}
