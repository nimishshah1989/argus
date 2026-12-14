import type { PoolClient, QueryResult } from 'pg';

type Db = Pick<PoolClient, 'query'>;
type Rows = QueryResult['rows'];

export async function insertBatch(
  tx: Db,
  input: { tenantId: string; startedAt: Date; stats: string },
): Promise<string> {
  const result = await tx.query(
    `INSERT INTO import_batch (tenant_id, source, status, started_at, stats)
       VALUES ($1, 'bhavin', 'running', $2, $3) RETURNING id`,
    [input.tenantId, input.startedAt, input.stats],
  );
  return result.rows[0].id as string;
}

/** Marks a running batch failed; returns the row count (1 when it was running). */
export async function failBatch(
  tx: Db,
  input: { stats: string; batchId: string; tenantId: string },
): Promise<number | null> {
  const result = await tx.query(
    `UPDATE import_batch SET status = 'failed', finished_at = clock_timestamp(), stats = $1
       WHERE id = $2 AND tenant_id = $3 AND source = 'bhavin' AND status = 'running'`,
    [input.stats, input.batchId, input.tenantId],
  );
  return result.rowCount;
}

export async function finishBatch(
  tx: Db,
  input: { status: string; stats: string; batchId: string; tenantId: string },
): Promise<void> {
  // The database clock: the import's rows carry the transaction's now(), which is later than any clock read before it.
  await tx.query(
    `UPDATE import_batch SET status = $1, finished_at = clock_timestamp(), stats = $2
       WHERE id = $3 AND tenant_id = $4 AND source = 'bhavin'`,
    [input.status, input.stats, input.batchId, input.tenantId],
  );
}

export async function updateImportRow(
  tx: Db,
  input: {
    status: 'imported' | 'skipped' | 'error';
    ticketId?: string;
    error?: string;
    rowId: string;
    tenantId: string;
    batchId: string;
  },
): Promise<void> {
  await tx.query(
    `UPDATE import_row SET status = $1, ticket_id = $2, error = $3
     WHERE id = $4 AND tenant_id = $5 AND batch_id = $6`,
    [
      input.status,
      input.ticketId ?? null,
      input.error ?? null,
      input.rowId,
      input.tenantId,
      input.batchId,
    ],
  );
}

interface NewImportRow {
  tenantId: string;
  batchId: string;
  rowNumber: number;
  sourceRef: string | null;
  payload: string;
}

export async function insertPendingRow(tx: Db, row: NewImportRow): Promise<string> {
  const result = await tx.query(
    `INSERT INTO import_row (tenant_id, batch_id, row_number, source_ref, status, payload)
     VALUES ($1,$2,$3,$4,'pending',$5) RETURNING id`,
    [row.tenantId, row.batchId, row.rowNumber, row.sourceRef, row.payload],
  );
  return result.rows[0].id as string;
}

export async function insertErrorRow(tx: Db, row: NewImportRow): Promise<void> {
  await tx.query(
    `INSERT INTO import_row (tenant_id, batch_id, row_number, source_ref, status, payload, error)
     VALUES ($1,$2,$3,$4,'error',$5,'raw_insert_failed')`,
    [row.tenantId, row.batchId, row.rowNumber, row.sourceRef, row.payload],
  );
}

/**
 * `erase_person` empties the stored raw envelope of any row that named the person (`{}`): the source text is the
 * personal data. Retention's purge keeps the format and hashes, so this is the only shape with no keys. Such a row
 * still says which ticket it made and which source id it came from, and nothing else.
 */
export const isErasedPayload = (payload: unknown): boolean =>
  typeof payload !== 'object' || payload === null || Object.keys(payload).length === 0;

/** How many rows of a batch had their raw envelope erased with a person. */
export async function erasedRowCount(tx: Db, tenantId: string, batchId: string): Promise<number> {
  const result = await tx.query(
    `SELECT count(*)::int AS n FROM import_row
     WHERE tenant_id = $1 AND batch_id = $2 AND payload = '{}'::jsonb`,
    [tenantId, batchId],
  );
  return result.rows[0].n as number;
}

export async function importedRowRows(tx: Db, tenantId: string, batchId: string): Promise<Rows> {
  const result = await tx.query(
    `SELECT row_number, source_ref, ticket_id, payload FROM import_row
     WHERE tenant_id = $1 AND batch_id = $2 AND status = 'imported' ORDER BY ticket_id`,
    [tenantId, batchId],
  );
  return result.rows;
}

/** Imported or skipped rows of finished batches of one contract (the ref is joined in by the caller). */
export async function provenanceRows(tx: Db, tenantId: string, contract: string): Promise<Rows> {
  const result = await tx.query(
    `SELECT r.source_ref, r.ticket_id, r.status, r.payload
     FROM import_row r
     JOIN import_batch b ON b.id = r.batch_id AND b.tenant_id = r.tenant_id
     WHERE r.tenant_id = $1 AND b.source = 'bhavin' AND b.status IN ('done','failed')
       AND b.stats->>'contract' = $2 AND r.status IN ('imported','skipped')`,
    [tenantId, contract],
  );
  return result.rows;
}

/** The source ids (his record or ticket ids) of every imported row that still has its ticket, whatever the contract. */
export async function heldSourceRefs(tx: Db, tenantId: string): Promise<Set<string>> {
  const result = await tx.query(
    `SELECT DISTINCT r.source_ref FROM import_row r
      WHERE r.tenant_id = $1 AND r.ticket_id IS NOT NULL AND r.source_ref IS NOT NULL`,
    [tenantId],
  );
  return new Set(result.rows.map((row) => (row as { source_ref: string }).source_ref));
}

export async function lockBatchRow(
  tx: Db,
  tenantId: string,
  batchId: string,
): Promise<{ status?: string; stats?: unknown } | undefined> {
  const result = await tx.query(
    `SELECT status, stats FROM import_batch
     WHERE id = $1 AND tenant_id = $2 AND source = 'bhavin' FOR UPDATE`,
    [batchId, tenantId],
  );
  return result.rows[0];
}

/**
 * Retention: drops the source content (`raw`, `canonicalJson`) of rows whose batch finished before `cutoff` (done, failed or
 * undone: all hold personal data in the raw payload). Keeps what a later replay and undo read: the format, both hashes and the entry type. Marked `purged`,
 * so a second run finds nothing. The row, its ticket link and the batch stay.
 */
export async function stripOldImportPayloads(
  tx: Db,
  tenantId: string,
  cutoff: Date,
): Promise<number> {
  const result = await tx.query(
    `UPDATE import_row r SET updated_at = now(), payload = jsonb_build_object(
         'format', r.payload -> 'format', 'rawSha256', r.payload -> 'rawSha256',
         'identitySha256', r.payload -> 'identitySha256',
         'raw', jsonb_build_object('entryType', r.payload #> '{raw,entryType}'), 'purged', true)
     FROM import_batch b
     WHERE r.tenant_id = $1 AND b.id = r.batch_id AND b.tenant_id = r.tenant_id
       AND b.status IN ('done', 'failed', 'undone') AND b.finished_at < $2
       AND r.payload ->> 'format' = 'argus.import-raw/v1' AND NOT (r.payload ? 'purged')`,
    [tenantId, cutoff],
  );
  return result.rowCount ?? 0;
}

export async function countImportBatches(tx: Db, tenantId: string): Promise<number> {
  const result = await tx.query(
    'SELECT count(*)::int AS n FROM import_batch WHERE tenant_id = $1',
    [tenantId],
  );
  return result.rows[0].n as number;
}

/** The workbook year (`lg-<year>-…` source reference) of each ticket a legacy load imported, by ticket id. */
export async function legacyYearByTicket(tx: Db, tenantId: string): Promise<Map<string, number>> {
  const rows = await tx.query(
    `SELECT ticket_id, substring(source_ref from '^lg-(\\d{4})-') AS year FROM import_row
      WHERE tenant_id = $1 AND status = 'imported' AND ticket_id IS NOT NULL AND source_ref ~ '^lg-\\d{4}-'`,
    [tenantId],
  );
  return new Map(rows.rows.map((row) => [row.ticket_id as string, Number(row.year)]));
}

export interface StuckBatch {
  id: string;
  startedAt: string;
  /** Rows of this batch that made a ticket. A batch with any is listed, never closed here. */
  imported: number;
}

/** Batches still marked running although they started before `cutoff`. Whether one is truly dead is the caller's check. */
export async function stuckBatches(tx: Db, tenantId: string, cutoff: Date): Promise<StuckBatch[]> {
  const result = await tx.query(
    `SELECT b.id, coalesce(b.started_at, b.created_at) AS "startedAt",
            (SELECT count(*)::int FROM import_row r
              WHERE r.batch_id = b.id AND r.tenant_id = b.tenant_id AND r.status = 'imported') AS imported
       FROM import_batch b
      WHERE b.tenant_id = $1 AND b.source = 'bhavin' AND b.status = 'running'
        AND coalesce(b.started_at, b.created_at) < $2
      ORDER BY b.created_at`,
    [tenantId, cutoff],
  );
  return result.rows.map((row) => ({
    id: row.id as string,
    startedAt: new Date(row.startedAt as string).toISOString(),
    imported: row.imported as number,
  }));
}

/**
 * True when no import of this customer is in flight. An import holds this lock for its whole transaction, and its
 * rows and tickets are invisible until it commits, so a "running" batch must not be judged while the lock is taken.
 */
export async function noImportInFlight(tx: Db, tenantId: string): Promise<boolean> {
  const result = await tx.query('SELECT pg_try_advisory_xact_lock(hashtext($1)) AS free', [
    `bhavin-import:${tenantId}`,
  ]);
  return result.rows[0].free === true;
}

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
