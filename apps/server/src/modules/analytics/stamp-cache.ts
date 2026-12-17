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

/**
 * The profile of answers the worker keeps in `kpi_snapshot` (one row per plant, key and date, with its stamp), so a
 * fresh API process or a moved stamp does not compute in the request when the worker already has. Never pruned with
 * the figures' `served` rows; each save drops this plant's rows of the same key from earlier dates.
 */
export const ANSWER_PROFILE = 'served_answer';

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

/** The fingerprint an answer is kept under: the plant's data stamp and the extra tables'. */
export async function answerStamp(
  tx: Db,
  tenantId: string,
  extraTables: readonly string[] = [],
): Promise<string> {
  return `${await dataStamp(tx, tenantId)}#${await extraStamp(tx, extraTables)}`;
}

const READ_SQL = `SELECT value FROM kpi_snapshot
  WHERE tenant_id = $1 AND profile = '${ANSWER_PROFILE}' AND key = $2
    AND subject_kind = 'plant' AND subject_key = '' AND as_of = $3::date`;

const SAVE_SQL = `INSERT INTO kpi_snapshot
       (tenant_id, profile, key, subject_kind, subject_key, period_start, period_end, as_of, run_id, value, computed_at)
VALUES ($1, '${ANSWER_PROFILE}', $2, 'plant', '', $3::date, $3::date, $3::date, gen_random_uuid(), $4::jsonb, clock_timestamp())
ON CONFLICT (tenant_id, profile, key, subject_kind, subject_key, period_start, period_end, as_of)
DO UPDATE SET value = EXCLUDED.value, computed_at = clock_timestamp(), updated_at = now(), run_id = EXCLUDED.run_id`;

const DROP_OLDER_SQL = `DELETE FROM kpi_snapshot
  WHERE tenant_id = $1 AND profile = '${ANSWER_PROFILE}' AND key = $2 AND as_of < $3::date`;

/** Where the worker's copy of an answer lives: a `kpi_snapshot` key and the plant date. */
export interface KeptAt {
  keptKey: string;
  asOf: string;
  /** Serve the kept answer even when the data moved since (the worker brings it up to date within seconds). */
  serveStale?: boolean;
}

/** The worker's kept answer for this key and date, with the stamp it was computed at. */
export async function readKeptAnswer<T>(
  tx: Db,
  tenantId: string,
  at: KeptAt,
): Promise<{ stamp: string; value: T } | null> {
  const row = (await tx.query(READ_SQL, [tenantId, at.keptKey, at.asOf])).rows[0];
  return (row?.value as { stamp: string; value: T } | undefined) ?? null;
}

/** Keeps an answer for this key and date and drops the same key's earlier dates. */
export async function keepAnswer(
  tx: Db,
  tenantId: string,
  at: KeptAt & { stamp: string; value: unknown },
): Promise<void> {
  const { stamp, value } = at;
  await tx.query(SAVE_SQL, [tenantId, at.keptKey, at.asOf, JSON.stringify({ stamp, value })]);
  await tx.query(DROP_OLDER_SQL, [tenantId, at.keptKey, at.asOf]);
}

function remember(cacheKey: string, value: unknown): void {
  kept.delete(cacheKey);
  kept.set(cacheKey, value);
  while (kept.size > MAX_KEPT) kept.delete(kept.keys().next().value as string);
}

/**
 * The answer for this plant, kind, key and data: this process's copy, else the worker's kept copy (`kept`), else
 * `compute`'s. With `kept.serveStale`, a kept copy from older data is served as it is rather than computed in the
 * request: the write that moved the data has already queued the worker's warm.
 */
export async function byDataStamp<T>(
  tx: Db,
  tenantId: string,
  input: {
    kind: string;
    key: string;
    extraTables?: readonly string[];
    kept?: KeptAt;
    compute: () => Promise<T>;
  },
): Promise<T> {
  const stamp = await answerStamp(tx, tenantId, input.extraTables);
  const cacheKey = `${input.kind}\u0000${tenantId}\u0000${input.key}\u0000${stamp}`;
  if (kept.has(cacheKey)) {
    const value = kept.get(cacheKey) as T;
    // Newest use last, so the oldest is the one dropped.
    remember(cacheKey, value);
    return value;
  }
  if (input.kept) {
    const stored = await readKeptAnswer<T>(tx, tenantId, input.kept);
    if (stored && stored.stamp === stamp) {
      remember(cacheKey, stored.value);
      return stored.value;
    }
    if (stored && input.kept.serveStale) return stored.value;
  }
  const value = await input.compute();
  remember(cacheKey, value);
  return value;
}

/** Test helper: forget every kept answer. */
export function clearStampCache(): void {
  kept.clear();
}
