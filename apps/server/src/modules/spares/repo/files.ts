import type { PoolClient } from 'pg';
import { LINE, lineOf, type LineRow } from '../repo.js';

type Db = Pick<PoolClient, 'query'>;

// The consumption file -------------------------------------------------------------------------------------------------

/**
 * Marks every waiting line as sent, at one time to the millisecond, and returns that time; null when nothing waits.
 * The time is how a file is known (and its name carries it to the millisecond), so no two files share one: a file is made one at a time per plant (the lock), and at
 * least a millisecond after the plant's last. Of two people pressing at once, the second finds only what is left.
 */
export async function markLinesSent(tx: Db, tenantId: string): Promise<Date | null> {
  await tx.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [
    `${tenantId}/spares:consumption`,
  ]);
  const result = await tx.query(
    // MATERIALIZED: clock_timestamp() is volatile, so without it the planner may read the clock once per row and a
    // file's lines could straddle a millisecond and split into two files.
    `WITH t AS MATERIALIZED (
       SELECT greatest(date_trunc('milliseconds', clock_timestamp()),
                       (SELECT max(exported_at) FROM spare_issue) + interval '1 millisecond') AS at)
     UPDATE spare_issue SET exported_at = t.at, updated_at = now()
       FROM t
      WHERE exported_at IS NULL AND voided_at IS NULL RETURNING exported_at`,
  );
  return result.rows[0] ? new Date(result.rows[0].exported_at as string) : null;
}

export async function linesSentAt(tx: Db, at: Date): Promise<LineRow[]> {
  const result = await tx.query(
    `SELECT ${LINE} FROM spare_issue i JOIN spare s ON s.id = i.spare_id
      WHERE i.exported_at = $1 ORDER BY s.code, i.issued_at, i.id`,
    [at],
  );
  return result.rows.map(lineOf);
}

export async function consumptionState(
  tx: Db,
): Promise<{ waiting: number; files: { sentAt: Date; lines: number }[] }> {
  const waiting = await tx.query(
    'SELECT count(*)::int AS n FROM spare_issue WHERE exported_at IS NULL AND voided_at IS NULL',
  );
  const files = await tx.query(
    `SELECT exported_at, count(*)::int AS n FROM spare_issue WHERE exported_at IS NOT NULL
      GROUP BY exported_at ORDER BY exported_at DESC LIMIT 60`,
  );
  return {
    waiting: waiting.rows[0].n as number,
    files: files.rows.map((row) => ({
      sentAt: new Date(row.exported_at as string),
      lines: row.n as number,
    })),
  };
}

// The stock file -------------------------------------------------------------------------------------------------------

export interface StockWrite {
  /** The spare the row updates, null for a new one. */
  id: string | null;
  code: string;
  name: string;
  unit: string | null;
  minQty: number | null;
  unitCost: number | null;
  stock: number;
}

/**
 * Loads the checked rows of one stock file: new codes become spares, known ones take the new figure and its date. A
 * blank minimum or price never erases what is saved. A known spare keeps its own unit: SAP's "EA" or "L" must not
 * quietly replace the plant's "nos" or "litre" (22 Dec sweep); the file's unit only names a new spare's. A spare the
 * file names is switched on again.
 */
export async function writeStockRows(
  tx: Db,
  input: { tenantId: string; batchId: string; asOf: Date; rows: readonly StockWrite[] },
): Promise<void> {
  const shape = `x(id uuid, code text, name text, unit text, "minQty" numeric, "unitCost" numeric, stock numeric)`;
  const rows = JSON.stringify(input.rows);
  await tx.query(
    `UPDATE spare s SET name = x.name, min_qty = COALESCE(x."minQty", s.min_qty),
            unit_cost = COALESCE(x."unitCost", s.unit_cost), stock_qty = x.stock, stock_as_of = $2,
            stock_batch_id = $3, active = s.active OR s.merged_into_id IS NULL, updated_at = now()
       FROM jsonb_to_recordset($1::jsonb) AS ${shape}
      WHERE s.id = x.id`,
    [rows, input.asOf, input.batchId],
  );
  await tx.query(
    `INSERT INTO spare (tenant_id, code, sap_code, name, unit, min_qty, unit_cost, stock_qty, stock_as_of, stock_batch_id)
     SELECT $4, x.code, x.code, x.name, COALESCE(x.unit, 'nos'), x."minQty", x."unitCost", x.stock, $2, $3
       FROM jsonb_to_recordset($1::jsonb) AS ${shape}
      WHERE x.id IS NULL`,
    [rows, input.asOf, input.batchId, input.tenantId],
  );
}
