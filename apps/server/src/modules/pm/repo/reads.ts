import type { PoolClient } from 'pg';
import { PM_OCCURRENCE_OPEN_STATES } from '@uptimo/shared';

type Db = Pick<PoolClient, 'query'>;

/** An open planned PM as the next-best rule counts it: which machine holds which day. */
export interface PlannedDay {
  id: string;
  machineId: string;
  plannedOn: string;
}

/** The plant's open planned PMs between two days, both inclusive, without a lock: a read for a suggestion. */
export async function openOccurrencesBetween(
  tx: Db,
  tenantId: string,
  range: { from: string; to: string },
): Promise<PlannedDay[]> {
  const rows = (
    await tx.query(
      `SELECT id, machine_id, planned_on::text AS planned_on FROM pm_occurrence
        WHERE tenant_id = $1 AND state = ANY($2::text[])
          AND planned_on BETWEEN $3::date AND $4::date
        ORDER BY planned_on, id`,
      [tenantId, PM_OCCURRENCE_OPEN_STATES, range.from, range.to],
    )
  ).rows;
  return rows.map((row) => ({
    id: row.id as string,
    machineId: row.machine_id as string,
    plannedOn: row.planned_on as string,
  }));
}

/** The jobs among `ticketIds` that belong to a planned PM date: that date already counts for its day. */
export async function ticketsOfOccurrences(
  tx: Db,
  tenantId: string,
  ticketIds: readonly string[],
): Promise<Set<string>> {
  if (ticketIds.length === 0) return new Set();
  const rows = (
    await tx.query(
      `SELECT ticket_id FROM pm_occurrence WHERE tenant_id = $1 AND ticket_id = ANY($2::uuid[])`,
      [tenantId, ticketIds],
    )
  ).rows;
  return new Set(rows.map((row) => row.ticket_id as string));
}
