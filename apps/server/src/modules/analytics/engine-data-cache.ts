import type { Pool, PoolClient } from 'pg';
import type { EngineData } from '@uptimo/domain';
import { withTenant } from '../../kernel/index.js';
import { jobTenantIds } from '../identity/index.js';
import { loadEngineData } from './load.js';
import { dataStamp } from './served.js';

type Db = Pick<PoolClient, 'query'>;

/**
 * The whole-plant load that the engine runs and the request-time readers (Fix Finder, Compare) need, read once per change of the plant's data
 * instead of once per request. The key is `dataStamp`, the same count/xmin stamp the kept figures run uses, so any
 * write to a table `loadEngineData` reads gives a fresh load. The kept load is frozen all the way down, so a reader
 * that tried to change it would fail loudly instead of changing the next request's answer. Up to `KEEP` plants stay in
 * this process; the oldest one goes first.
 */
const KEEP = 4;
const kept = new Map<string, { stamp: string; data: EngineData }>();
let loads = 0;

function frozen<T>(value: T): T {
  if (value === null || typeof value !== 'object' || Object.isFrozen(value)) return value;
  Object.freeze(value);
  for (const inner of Object.values(value)) frozen(inner);
  return value;
}

export async function engineDataNow(tx: Db, tenantId: string): Promise<EngineData> {
  const stamp = await dataStamp(tx, tenantId);
  const hit = kept.get(tenantId);
  if (hit && hit.stamp === stamp) return hit.data;
  const data = frozen(await loadEngineData(tx, tenantId));
  loads += 1;
  kept.delete(tenantId);
  kept.set(tenantId, { stamp, data });
  while (kept.size > KEEP) kept.delete(kept.keys().next().value as string);
  return data;
}

/** How many whole-plant loads this process has made through `engineDataNow` (tests). */
export const engineDataLoads = (): number => loads;

const refreshing = new Set<string>();

/** Loads the plant again in its own transaction, after the reply; one at a time per plant. A failure only waits for the next read. */
function refreshLater(pool: Pool, tenantId: string): void {
  if (refreshing.has(tenantId)) return;
  refreshing.add(tenantId);
  void withTenant(pool, tenantId, (tx) => engineDataNow(tx, tenantId))
    .catch(() => undefined)
    .finally(() => refreshing.delete(tenantId));
}

/**
 * The plant's load for a reader that may answer from the load before the latest write (ADR 0271): Compare looks at a
 * machine's year, which one write seconds ago does not change. A kept load of an older stamp answers at once and the new
 * load starts behind it, so the next read has it; the answer says it is `stale` so the page reads again. Only a
 * caller that can take that (`staleOk`, the app's `STALE_OK_HEADER`) gets it; any other waits for the fresh load. Only a plant with
 * no kept load waits for one. On Cosmos a write
 * before almost every Compare read made each one reload the whole plant in the request (1.3 s, 22 Dec).
 */
export async function engineDataRecent(
  pool: Pool,
  tx: Db,
  tenantId: string,
  staleOk: boolean,
): Promise<{ data: EngineData; stale: boolean }> {
  if (!staleOk) return { data: await engineDataNow(tx, tenantId), stale: false };
  const stamp = await dataStamp(tx, tenantId);
  const hit = kept.get(tenantId);
  if (hit && hit.stamp !== stamp) {
    refreshLater(pool, tenantId);
    return { data: hit.data, stale: true };
  }
  return { data: await engineDataNow(tx, tenantId), stale: false };
}

/**
 * A server that starts (each deploy) loads the plants it will be asked about, behind its listener, so the first Compare
 * or Fix Finder read finds a kept load instead of loading the whole plant in the request (1.1 s on Cosmos, 22 Dec:
 * eleven deploys, eleven slow first reads). One plant at a time, at most the number kept; a failure only logs.
 */
export async function loadPlantsOnStart(
  pool: Pool,
  log: (error: unknown, tenantId: string) => void,
): Promise<void> {
  for (const tenantId of (await jobTenantIds(pool)).slice(0, KEEP))
    try {
      await withTenant(pool, tenantId, (tx) => engineDataNow(tx, tenantId));
    } catch (error) {
      log(error, tenantId);
    }
}
