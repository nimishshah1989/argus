import type { PoolClient } from 'pg';
import { dataStamp } from './served.js';

type Db = Pick<PoolClient, 'query'>;

/**
 * A few analytics answers kept in this process, keyed by the plant's data stamp (`dataStamp`: row counts and row
 * versions of every table the engine loader reads, the plant's name and zone, and the build). The Action Center board
 * and the insights each loaded the plant's whole history and recomputed on every read (1.1 s and 3.7 s on Cosmos,
 * 17 Dec), and the Action Center is read again every minute by each open screen. While the stamp has not moved, the
 * answer cannot have changed, so it is served from here; a write to any stamped table moves the stamp and the next
 * read computes afresh. A write transaction sees its own rows' new versions, so it never reads an answer from before
 * its write. `extraTables` adds tables an answer reads that the stamp does not cover.
 */
const MAX_KEPT = 16;
const kept = new Map<string, unknown>();

/** Row count and version sums of tables outside `dataStamp`, in the same form. */
async function extraStamp(tx: Db, tables: readonly string[]): Promise<string> {
  if (tables.length === 0) return '';
  const parts = tables.map(
    (table, index) =>
      `(SELECT count(*) || ':' || coalesce(max(xmin::text::bigint), 0) || ':' || coalesce(sum(xmin::text::bigint), 0) FROM ${table}) AS t${index}`,
  );
  const row = (await tx.query(`SELECT ${parts.join(', ')}`)).rows[0] as Record<string, string>;
  return tables.map((_, index) => row[`t${index}`]).join('|');
}

/** The kept answer for this plant, kind, key and data, or `compute`'s, which is then kept. */
export async function byDataStamp<T>(
  tx: Db,
  tenantId: string,
  input: {
    kind: string;
    key: string;
    extraTables?: readonly string[];
    compute: () => Promise<T>;
  },
): Promise<T> {
  const stamp = `${await dataStamp(tx, tenantId)}#${await extraStamp(tx, input.extraTables ?? [])}`;
  const cacheKey = `${input.kind}\u0000${tenantId}\u0000${input.key}\u0000${stamp}`;
  if (kept.has(cacheKey)) {
    const value = kept.get(cacheKey) as T;
    // Newest use last, so the oldest is the one dropped.
    kept.delete(cacheKey);
    kept.set(cacheKey, value);
    return value;
  }
  const value = await input.compute();
  kept.set(cacheKey, value);
  while (kept.size > MAX_KEPT) kept.delete(kept.keys().next().value as string);
  return value;
}

/** Test helper: forget every kept answer. */
export function clearStampCache(): void {
  kept.clear();
}
