import type { PoolClient } from 'pg';

type Db = Pick<PoolClient, 'query'>;

export interface TicketSearchRow {
  id: string;
  ref: string;
  kind: 'stopped' | 'support' | 'general';
  status: 'open' | 'working' | 'waiting' | 'closed' | 'cancelled';
  problem: string;
  machine_id: string | null;
  reported_at: Date;
}

/**
 * Tickets whose number or problem text holds the text. A number is also matched without its punctuation ("bd41" finds
 * BD-0041). The number that is the text comes first, then numbers that hold it, then problem text, newest first within
 * each. `kinds` names the kinds of work the plant has switched on; the others are never found.
 */
export async function searchTickets(
  tx: Db,
  tenantId: string,
  terms: { like: string; bare: string },
  options: { kinds: readonly string[]; limit: number },
): Promise<TicketSearchRow[]> {
  return (
    await tx.query(
      `WITH t AS (
         SELECT id, ref, kind, status, problem, machine_id, reported_at,
                regexp_replace(lower(ref), '[^a-z0-9]', '', 'g') AS bare
           FROM ticket WHERE tenant_id = $1 AND kind = ANY($4::text[])
       )
       SELECT id, ref, kind, status, problem, machine_id, reported_at FROM t
        WHERE ($3 <> '' AND bare LIKE '%' || $3 || '%')
           OR lower(ref) LIKE $2 ESCAPE '\\'
           OR lower(problem) LIKE $2 ESCAPE '\\'
        ORDER BY CASE WHEN $3 <> '' AND bare = $3 THEN 0
                      WHEN ($3 <> '' AND bare LIKE '%' || $3 || '%') OR lower(ref) LIKE $2 ESCAPE '\\' THEN 1
                      ELSE 2 END,
                 reported_at DESC, id
        LIMIT $5`,
      [tenantId, terms.like, terms.bare, options.kinds, options.limit],
    )
  ).rows;
}

/** Per machine: tickets open on it now, and breakdowns (`stopped`, not cancelled) ever logged on it. */
export async function machineTicketCounts(
  tx: Db,
  tenantId: string,
  machineIds: readonly string[],
): Promise<Map<string, { open: number; breakdowns: number }>> {
  if (machineIds.length === 0) return new Map();
  const rows: { machine_id: string; open: number; breakdowns: number }[] = (
    await tx.query(
      `SELECT machine_id,
              count(*) FILTER (WHERE status IN ('open', 'working', 'waiting'))::int AS open,
              count(*) FILTER (WHERE kind = 'stopped' AND status <> 'cancelled')::int AS breakdowns
         FROM ticket
        WHERE tenant_id = $1 AND machine_id = ANY($2::uuid[])
        GROUP BY machine_id`,
      [tenantId, machineIds],
    )
  ).rows;
  return new Map(
    rows.map((row) => [row.machine_id, { open: row.open, breakdowns: row.breakdowns }]),
  );
}
