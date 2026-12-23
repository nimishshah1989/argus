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

/** The oldest open breakdown of each machine that has one: the calendar marks those machines' PMs "machine down". */
export async function openBreakdownByMachine(
  tx: Db,
  tenantId: string,
  machineIds: readonly string[],
): Promise<Map<string, { ticketId: string; ref: string }>> {
  if (machineIds.length === 0) return new Map();
  const rows = (
    await tx.query(
      `SELECT DISTINCT ON (machine_id) machine_id, id, ref FROM ticket
        WHERE tenant_id = $1 AND machine_id = ANY($2::uuid[]) AND ${BREAKDOWN}
          AND status IN ('open', 'working', 'waiting')
        ORDER BY machine_id, reported_at, id`,
      [tenantId, [...new Set(machineIds)]],
    )
  ).rows;
  return new Map(
    rows.map((row) => [
      row.machine_id as string,
      { ticketId: row.id as string, ref: row.ref as string },
    ]),
  );
}

export interface BreakdownFacts {
  id: string;
  ref: string;
  machineId: string;
  reportedAt: Date;
}

/**
 * The breakdowns reported on these machines between two plant days, a cancelled one left out. The range is taken a
 * day wider at each end, because a plant day is not a UTC day; the caller works out the plant day of each.
 */
export async function breakdownsReportedBetween(
  tx: Db,
  tenantId: string,
  q: { machineIds: readonly string[]; from: string; to: string },
): Promise<BreakdownFacts[]> {
  if (q.machineIds.length === 0) return [];
  const rows = (
    await tx.query(
      `SELECT id, ref, machine_id, reported_at FROM ticket
        WHERE tenant_id = $1 AND machine_id = ANY($2::uuid[]) AND ${BREAKDOWN}
          AND status <> 'cancelled'
          AND reported_at >= $3::date - 1 AND reported_at < $4::date + 2
        ORDER BY reported_at, id`,
      [tenantId, q.machineIds, q.from, q.to],
    )
  ).rows;
  return rows.map((row) => ({
    id: row.id as string,
    ref: row.ref as string,
    machineId: row.machine_id as string,
    reportedAt: new Date(row.reported_at as string | number | Date),
  }));
}
