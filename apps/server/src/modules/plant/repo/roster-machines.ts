import type { PoolClient } from 'pg';
import type { PlannerMachine } from '@uptimo/shared';

type Db = Pick<PoolClient, 'query'>;

/**
 * The machines the manpower planner knows: every machine that is not scrapped, with where it stands. A machine
 * `needsPosition` when its segment is one of `staffedSegments` (the planner's rules, ADR 0100) and it is in use.
 */
export async function rosterMachines(
  tx: Db,
  tenantId: string,
  staffedSegments: readonly string[],
): Promise<PlannerMachine[]> {
  const rows = await tx.query(
    `SELECT m.id, m.code, m.category, m.cell, m.location,
            (m.status = 'active' AND s.code = ANY($2::text[])) IS TRUE AS needs_position
     FROM machine m LEFT JOIN segment s ON s.id = m.segment_id
     WHERE m.tenant_id = $1 AND m.status <> 'scrapped'
     ORDER BY m.code`,
    [tenantId, staffedSegments],
  );
  return rows.rows.map((r) => ({
    id: r.id,
    code: r.code,
    category: r.category,
    cell: r.cell,
    location: r.location,
    needsPosition: r.needs_position,
  }));
}
