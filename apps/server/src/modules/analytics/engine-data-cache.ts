import type { PoolClient } from 'pg';
import type { EngineData } from '@uptimo/domain';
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
