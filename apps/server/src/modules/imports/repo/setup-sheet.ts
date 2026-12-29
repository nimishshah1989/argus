import type { PoolClient } from 'pg';

type Db = Pick<PoolClient, 'query'>;

/** A sheet row as kept: `status` pending = draft, imported = saved, error = the loader refused it. */
export interface KeptSheetRow {
  row: number;
  status: 'pending' | 'imported' | 'error';
  error: string | null;
  cells: string[];
}

const sourceOf = (step: string) => `setup-sheet:${step}`;

/**
 * The setup sheet's tab of one list (ADR 0362): one `import_batch` per company and list, `source` = `setup-sheet:<step>`,
 * kept `pending` for as long as the sheet is used, its rows in `import_row`. Not `setup:%`, so no upload replaces it and
 * the upload retention never closes it. Made on first use, under a lock, so two first saves make one.
 */
export async function setupSheetBatch(tx: Db, tenantId: string, step: string): Promise<string> {
  const source = sourceOf(step);
  await tx.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [
    `${tenantId}/${source}`,
  ]);
  const found = await tx.query(
    `SELECT id FROM import_batch WHERE tenant_id = $1 AND source = $2 AND status = 'pending'
      ORDER BY created_at LIMIT 1`,
    [tenantId, source],
  );
  if (found.rows[0]) return found.rows[0].id as string;
  const made = await tx.query(
    `INSERT INTO import_batch (tenant_id, source, status, started_at, stats)
     VALUES ($1, $2, 'pending', clock_timestamp(), '{"sheet": true}') RETURNING id`,
    [tenantId, source],
  );
  return made.rows[0].id as string;
}

/** The tab's rows in sheet order; none when the tab was never typed in. */
export async function setupSheetRows(
  tx: Db,
  tenantId: string,
  step: string,
): Promise<KeptSheetRow[]> {
  const rows = await tx.query(
    `SELECT r.row_number, r.status, r.error, r.payload
       FROM import_row r JOIN import_batch b ON b.id = r.batch_id
      WHERE b.tenant_id = $1 AND b.source = $2 AND b.status = 'pending'
      ORDER BY r.row_number`,
    [tenantId, sourceOf(step)],
  );
  return rows.rows.map((r) => ({
    row: r.row_number as number,
    status: r.status as KeptSheetRow['status'],
    error: (r.error as string | null) ?? null,
    cells: Array.isArray(r.payload?.cells) ? (r.payload.cells as string[]) : [],
  }));
}

/** Keeps one row as it stands now, replacing what the row held before. */
export async function keepSetupSheetRow(
  tx: Db,
  input: { tenantId: string; batchId: string } & KeptSheetRow,
): Promise<void> {
  await tx.query(
    `INSERT INTO import_row (tenant_id, batch_id, row_number, status, error, payload)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (batch_id, row_number)
     DO UPDATE SET status = EXCLUDED.status, error = EXCLUDED.error, payload = EXCLUDED.payload, updated_at = now()`,
    [
      input.tenantId,
      input.batchId,
      input.row,
      input.status,
      input.error,
      JSON.stringify({ cells: input.cells }),
    ],
  );
}

/** Takes a row off the sheet. What a saved row put into Uptimo stays there. */
export async function dropSetupSheetRow(tx: Db, batchId: string, row: number): Promise<void> {
  await tx.query('DELETE FROM import_row WHERE batch_id = $1 AND row_number = $2', [batchId, row]);
}
