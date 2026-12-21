import type { PoolClient } from 'pg';

type Db = Pick<PoolClient, 'query'>;

/**
 * A breakdown as the PM workflow reads it (ADR 0098): a ticket where a machine stopped or is struggling. Planned
 * work (a PM job, an inspection) and work requests are kind `general`, and a task under another ticket has a parent;
 * none of them is a breakdown.
 */
const BREAKDOWN = `kind <> 'general' AND parent_id IS NULL`;

export interface OpenBreakdownFacts {
  id: string;
  ref: string;
  /** When the machine is expected back, where a person recorded it on a pause or an update. */
  expectedBackAt: Date | null;
}

/** The breakdowns of one machine that are open, being worked or waiting. */
export async function openBreakdownsOfMachine(
  tx: Db,
  tenantId: string,
  machineId: string,
): Promise<OpenBreakdownFacts[]> {
  const rows = (
    await tx.query(
      `SELECT id, ref, expected_back_at FROM ticket
        WHERE tenant_id = $1 AND machine_id = $2 AND ${BREAKDOWN}
          AND status IN ('open', 'working', 'waiting')
        ORDER BY reported_at, id`,
      [tenantId, machineId],
    )
  ).rows;
  return rows.map((row) => ({
    id: row.id as string,
    ref: row.ref as string,
    expectedBackAt:
      row.expected_back_at === null
        ? null
        : new Date(row.expected_back_at as string | number | Date),
  }));
}
