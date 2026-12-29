import type { PoolClient, QueryResult } from 'pg';

type Db = Pick<PoolClient, 'query'>;
type Rows = QueryResult['rows'];

/**
 * An upload nobody loaded is closed: its rows drop what they said (a file of people is personal data) and say why they
 * were never loaded. Used when a newer upload of the step replaces it, and by retention for one left behind.
 */
export async function dropUnloadedSetupBatches(
  tx: Db,
  tenantId: string,
  which: { source: string } | { before: Date },
): Promise<number> {
  const source = 'source' in which ? which.source : null;
  const before = 'before' in which ? which.before : null;
  const reason = source ? 'Replaced by a newer upload before it was loaded' : 'Never loaded';
  // The batch is locked before its rows, the order a load takes them in, so the two can never wait on each other.
  const mine = await tx.query(
    `SELECT id FROM import_batch
      WHERE tenant_id = $1 AND status = 'pending' AND source LIKE 'setup:%'
        AND ($2::text IS NULL OR source = $2) AND ($3::timestamptz IS NULL OR started_at < $3)
      FOR UPDATE`,
    [tenantId, source, before],
  );
  const ids = mine.rows.map((row) => row.id as string);
  if (ids.length === 0) return 0;
  await tx.query(
    `UPDATE import_row SET payload = '{}', status = 'skipped', error = $2, updated_at = now()
      WHERE batch_id = ANY($1::uuid[])`,
    [ids, reason],
  );
  await tx.query(
    `UPDATE import_batch SET status = 'failed', finished_at = clock_timestamp(), updated_at = now()
      WHERE id = ANY($1::uuid[])`,
    [ids],
  );
  return ids.length;
}

/** Company setup (ADR 0135): one uploaded file is one batch, `source` = `setup:<step>`, kept `pending` until applied. */
export async function insertSetupBatch(
  tx: Db,
  input: { tenantId: string; step: string; stats: string; rows: readonly unknown[] },
): Promise<string> {
  const source = `setup:${input.step}`;
  // One upload of a step at a time: two at once would both find nothing to replace, and both stay loadable.
  await tx.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [
    `${input.tenantId}/${source}`,
  ]);
  await dropUnloadedSetupBatches(tx, input.tenantId, { source });
  const batch = await tx.query(
    `INSERT INTO import_batch (tenant_id, source, status, started_at, stats)
     VALUES ($1, $2, 'pending', clock_timestamp(), $3) RETURNING id`,
    [input.tenantId, source, input.stats],
  );
  const batchId = batch.rows[0].id as string;
  await tx.query(
    `INSERT INTO import_row (tenant_id, batch_id, row_number, status, payload)
     SELECT $1, $2, (item ->> 'row')::int, 'pending', item FROM jsonb_array_elements($3::jsonb) AS item`,
    [input.tenantId, batchId, JSON.stringify(input.rows)],
  );
  return batchId;
}

/** The unapplied batch and its rows in file order, locked; undefined when it is not there or already applied. */
export async function pendingSetupBatch(
  tx: Db,
  batchId: string,
): Promise<{ step: string; rows: Rows } | undefined> {
  const batch = await tx.query(
    `SELECT source FROM import_batch
      WHERE id = $1 AND source LIKE 'setup:%' AND source NOT LIKE 'setup:doc:%' AND status = 'pending' FOR UPDATE`,
    [batchId],
  );
  if (!batch.rows[0]) return undefined;
  const rows = await tx.query(
    'SELECT payload FROM import_row WHERE batch_id = $1 ORDER BY row_number',
    [batchId],
  );
  return { step: (batch.rows[0].source as string).slice('setup:'.length), rows: rows.rows };
}

/** The applied batch keeps what happened to each row and drops what the row said: the plant's tables hold that now. */
export async function finishSetupBatch(
  tx: Db,
  input: { batchId: string; stats: string; rows: readonly unknown[] },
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

/** A document handed over for reading (ADR 0136): one batch, `source` = `setup:doc:<step>`, one row per page. */
export async function insertSetupDocument(
  tx: Db,
  input: { tenantId: string; step: string; fileName: string | null; pages: readonly string[] },
): Promise<string> {
  const source = `setup:doc:${input.step}`;
  // One document of a step at a time, as for a file (`insertSetupBatch`).
  await tx.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [
    `${input.tenantId}/${source}`,
  ]);
  await dropUnloadedSetupBatches(tx, input.tenantId, { source });
  const batch = await tx.query(
    `INSERT INTO import_batch (tenant_id, source, status, started_at, stats)
     VALUES ($1, $2, 'pending', clock_timestamp(), $3) RETURNING id`,
    [input.tenantId, source, JSON.stringify({ fileName: input.fileName })],
  );
  const batchId = batch.rows[0].id as string;
  await tx.query(
    `INSERT INTO import_row (tenant_id, batch_id, row_number, status, payload)
     SELECT $1, $2, page, 'pending', jsonb_build_object('text', text)
       FROM unnest($3::text[]) WITH ORDINALITY AS t(text, page)`,
    [input.tenantId, batchId, input.pages],
  );
  return batchId;
}

export interface SetupDocumentPages {
  step: string;
  fileName: string | null;
  startedAt: Date;
  pages: { page: number; text: string }[];
}

/** The pages of a document not yet read into a preview, in order; undefined once it is read, replaced or closed. */
export async function setupDocumentPages(
  tx: Db,
  batchId: string,
  lock = false,
): Promise<SetupDocumentPages | undefined> {
  const batch = await tx.query(
    `SELECT source, stats, started_at FROM import_batch
      WHERE id = $1 AND source LIKE 'setup:doc:%' AND status = 'pending' ${lock ? 'FOR UPDATE' : ''}`,
    [batchId],
  );
  const found = batch.rows[0];
  if (!found) return undefined;
  const rows = await tx.query(
    `SELECT row_number, payload ->> 'text' AS text FROM import_row WHERE batch_id = $1 ORDER BY row_number`,
    [batchId],
  );
  return {
    step: (found.source as string).slice('setup:doc:'.length),
    fileName: (found.stats?.fileName as string | undefined) ?? null,
    startedAt: found.started_at as Date,
    pages: rows.rows.map((row) => ({ page: Number(row.row_number), text: row.text as string })),
  };
}

/** A document that was read (or could not be) keeps no page text: its rows are in the preview, or nowhere. */
export async function closeSetupDocument(tx: Db, batchId: string, read: boolean): Promise<void> {
  await tx.query(
    `UPDATE import_row SET payload = '{}', status = $2, updated_at = now() WHERE batch_id = $1`,
    [batchId, read ? 'imported' : 'skipped'],
  );
  await tx.query(
    `UPDATE import_batch SET status = $2, finished_at = clock_timestamp(), updated_at = now() WHERE id = $1`,
    [batchId, read ? 'done' : 'failed'],
  );
}

/** When a file of each step was last applied, by step. */
export async function lastSetupLoads(tx: Db): Promise<Map<string, string>> {
  const result = await tx.query(
    `SELECT source, max(finished_at) AS at FROM import_batch
      WHERE source LIKE 'setup:%' AND source NOT LIKE 'setup:doc:%' AND status = 'done' GROUP BY source`,
  );
  return new Map(
    result.rows.map((row) => [
      (row.source as string).slice('setup:'.length),
      new Date(row.at as string).toISOString(),
    ]),
  );
}

/** A loaded-but-unapplied setup file's preview counts and file name (what its apply would change). */
export async function pendingSetupPreview(
  tx: Db,
  batchId: string,
): Promise<{ step: string; fileName: string; change: number } | undefined> {
  const row = (
    await tx.query(
      `SELECT source, stats FROM import_batch
        WHERE id = $1 AND source LIKE 'setup:%' AND source NOT LIKE 'setup:doc:%' AND status = 'pending'`,
      [batchId],
    )
  ).rows[0];
  if (!row) return undefined;
  const stats = (row.stats ?? {}) as { fileName?: string; preview?: { change?: number } };
  return {
    step: (row.source as string).slice('setup:'.length),
    fileName: stats.fileName ?? '',
    change: Number(stats.preview?.change ?? 0),
  };
}
