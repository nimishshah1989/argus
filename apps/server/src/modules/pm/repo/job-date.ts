import type { PoolClient } from 'pg';

// What a PM job reads of its planned date.
type Db = Pick<PoolClient, 'query'>;

/** The planned date a PM job belongs to, without a lock; null for a job raised with no PM date. */
export async function occurrenceIdOfTicket(
  tx: Db,
  tenantId: string,
  ticketId: string,
): Promise<string | null> {
  const rows = (
    await tx.query('SELECT id FROM pm_occurrence WHERE tenant_id = $1 AND ticket_id = $2', [
      tenantId,
      ticketId,
    ])
  ).rows as { id: string }[];
  return rows[0]?.id ?? null;
}

/** The plan of the date a PM job was raised for; null for a job no date holds. */
export async function planOfTicket(
  tx: Db,
  tenantId: string,
  ticketId: string,
): Promise<string | null> {
  const row = (
    await tx.query(
      'SELECT pm_plan_id FROM pm_occurrence WHERE tenant_id = $1 AND ticket_id = $2 LIMIT 1',
      [tenantId, ticketId],
    )
  ).rows[0] as { pm_plan_id: string } | undefined;
  return row?.pm_plan_id ?? null;
}

/** The day a PM job was planned for, as its form prints it ("Plan Date"); null for a job with no PM date. */
export async function plannedOnOfTicket(
  tx: Db,
  tenantId: string,
  ticketId: string,
): Promise<string | null> {
  const row = (
    await tx.query(
      `SELECT planned_on::text AS planned_on FROM pm_occurrence
       WHERE tenant_id = $1 AND ticket_id = $2 ORDER BY planned_on DESC LIMIT 1`,
      [tenantId, ticketId],
    )
  ).rows[0] as { planned_on: string } | undefined;
  return row?.planned_on ?? null;
}
