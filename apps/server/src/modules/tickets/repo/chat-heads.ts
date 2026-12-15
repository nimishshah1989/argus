import type { PoolClient } from 'pg';

type Db = Pick<PoolClient, 'query'>;

/** What a ticket's chat shows of its ticket (ADR 0160): its reference and the state its status colour comes from. */
export interface TicketChatHead {
  ref: string;
  kind: 'stopped' | 'support' | 'general';
  status: 'open' | 'working' | 'waiting' | 'closed' | 'cancelled';
  running: boolean;
}

export async function ticketChatHeads(
  tx: Db,
  tenantId: string,
  ids: readonly string[],
): Promise<Map<string, TicketChatHead>> {
  if (ids.length === 0) return new Map();
  const result = await tx.query(
    `SELECT id, ref, kind, status, (machine_running_at IS NOT NULL) AS running
       FROM ticket WHERE tenant_id = $1 AND id = ANY($2::uuid[])`,
    [tenantId, ids],
  );
  return new Map(
    result.rows.map((r) => [
      r.id as string,
      { ref: r.ref, kind: r.kind, status: r.status, running: r.running } as TicketChatHead,
    ]),
  );
}
