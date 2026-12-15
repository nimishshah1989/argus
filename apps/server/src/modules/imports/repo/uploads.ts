import type { PoolClient } from 'pg';

type Db = Pick<PoolClient, 'query'>;

/**
 * A file a person uploads, checks and then loads, for a module outside imports (the spares stock file, ADR 0090): one
 * upload is one `import_batch` named by its `source`, `pending` until loaded, and its rows are the file's rows. A newer
 * upload of the same source replaces an unloaded older one, so only one can ever be loaded.
 */
export async function insertUploadBatch(
  tx: Db,
  input: { tenantId: string; source: string; stats: string; rows: readonly { row: number }[] },
): Promise<string> {
  // One upload of a source at a time: two at once would both find nothing to replace, and both stay loadable.
  await tx.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [
    `${input.tenantId}/${input.source}`,
  ]);
  const old = await tx.query(
    `SELECT id FROM import_batch WHERE tenant_id = $1 AND source = $2 AND status = 'pending' FOR UPDATE`,
    [input.tenantId, input.source],
  );
  const ids = old.rows.map((row) => row.id as string);
  if (ids.length > 0) {
    await tx.query(
      `UPDATE import_row SET payload = '{}', status = 'skipped', updated_at = now(),
              error = 'Replaced by a newer upload before it was loaded'
        WHERE batch_id = ANY($1::uuid[])`,
      [ids],
    );
    await tx.query(
      `UPDATE import_batch SET status = 'failed', finished_at = clock_timestamp(), updated_at = now()
        WHERE id = ANY($1::uuid[])`,
      [ids],
    );
  }
  const batch = await tx.query(
    `INSERT INTO import_batch (tenant_id, source, status, started_at, stats)
     VALUES ($1, $2, 'pending', clock_timestamp(), $3) RETURNING id`,
    [input.tenantId, input.source, input.stats],
  );
  const batchId = batch.rows[0].id as string;
  await tx.query(
    `INSERT INTO import_row (tenant_id, batch_id, row_number, status, payload)
     SELECT $1, $2, (item ->> 'row')::int, 'pending', item FROM jsonb_array_elements($3::jsonb) AS item`,
    [input.tenantId, batchId, JSON.stringify(input.rows)],
  );
  return batchId;
}

/** The unloaded batch of this source with its rows in file order, locked; undefined when it is gone or loaded. */
export async function pendingUploadBatch(
  tx: Db,
  batchId: string,
  source: string,
): Promise<{ stats: Record<string, unknown>; rows: unknown[] } | undefined> {
  const batch = await tx.query(
    `SELECT stats FROM import_batch WHERE id = $1 AND source = $2 AND status = 'pending' FOR UPDATE`,
    [batchId, source],
  );
  if (!batch.rows[0]) return undefined;
  const rows = await tx.query(
    'SELECT payload FROM import_row WHERE batch_id = $1 ORDER BY row_number',
    [batchId],
  );
  return {
    stats: batch.rows[0].stats as Record<string, unknown>,
    rows: rows.rows.map((row) => row.payload as unknown),
  };
}

/** The loaded batch keeps what happened to each row and drops what the row said: the module's tables hold that now. */
export async function finishUploadBatch(
  tx: Db,
  input: {
    batchId: string;
    stats: string;
    /** `same`: the row changed nothing and is kept as skipped; `new` and `changed` rows are kept as imported. */
    rows: readonly {
      row: number;
      state: 'new' | 'changed' | 'same' | 'error';
      problem: string | null;
    }[];
  },
): Promise<void> {
  await tx.query(
    `UPDATE import_row r SET payload = '{}', updated_at = now(), error = item ->> 'problem',
            status = CASE item ->> 'state' WHEN 'error' THEN 'error' WHEN 'same' THEN 'skipped' ELSE 'imported' END
       FROM jsonb_array_elements($2::jsonb) AS item
      WHERE r.batch_id = $1 AND r.row_number = (item ->> 'row')::int`,
    [input.batchId, JSON.stringify(input.rows)],
  );
  await tx.query(
    `UPDATE import_batch SET status = 'done', finished_at = clock_timestamp(), updated_at = now(),
            stats = stats || $2::jsonb WHERE id = $1`,
    [input.batchId, input.stats],
  );
}

/**
 * An upload of this source that nobody loaded since `before` is closed and emptied, as a replaced one is: the file's
 * rows are not kept for ever waiting for a press that will not come. Returns how many uploads were closed.
 */
export async function dropStaleUploadBatches(
  tx: Db,
  input: { tenantId: string; source: string; before: Date },
): Promise<number> {
  const old = await tx.query(
    `SELECT id FROM import_batch
      WHERE tenant_id = $1 AND source = $2 AND status = 'pending' AND started_at < $3 FOR UPDATE`,
    [input.tenantId, input.source, input.before],
  );
  const ids = old.rows.map((row) => row.id as string);
  if (ids.length === 0) return 0;
  await tx.query(
    `UPDATE import_row SET payload = '{}', status = 'skipped', error = 'Never loaded', updated_at = now()
      WHERE batch_id = ANY($1::uuid[])`,
    [ids],
  );
  await tx.query(
    `UPDATE import_batch SET status = 'failed', finished_at = clock_timestamp(), updated_at = now()
      WHERE id = ANY($1::uuid[])`,
    [ids],
  );
  return ids.length;
}
