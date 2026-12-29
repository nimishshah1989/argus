import type { PoolClient } from 'pg';

type Db = Pick<PoolClient, 'query'>;

/** Per list, the rows the latest load of it could not save: what the person still has to fix in the file. */
export async function setupRowsToFix(tx: Db): Promise<Map<string, number>> {
  const result = await tx.query(
    `SELECT DISTINCT ON (b.source) b.source,
            (SELECT count(*) FROM import_row r WHERE r.batch_id = b.id AND r.status = 'error')::int AS errors
       FROM import_batch b
      WHERE b.source LIKE 'setup:%' AND b.source NOT LIKE 'setup:doc:%' AND b.status = 'done'
      ORDER BY b.source, b.finished_at DESC`,
  );
  return new Map(
    result.rows.map((row) => [(row.source as string).slice('setup:'.length), row.errors as number]),
  );
}
