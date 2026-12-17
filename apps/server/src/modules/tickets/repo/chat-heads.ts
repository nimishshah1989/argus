import type { PoolClient } from 'pg';

type Db = Pick<PoolClient, 'query'>;

/** What a ticket's chat shows of its ticket (ADR 0160): its reference and the state its status colour comes from. */
export interface TicketChatHead {
  ref: string;
  kind: 'stopped' | 'support' | 'general';
  status: 'open' | 'working' | 'waiting' | 'closed' | 'cancelled';
  running: boolean;
  /** Its lead and the crew still on it (ADR 0161): who a mention's "Join" is no longer for. */
  onIt: string[];
  /** Who a supervisor asked to take it (ADR 0162), else null. */
  assignedTo: string | null;
}

export async function ticketChatHeads(
  tx: Db,
  tenantId: string,
  ids: readonly string[],
): Promise<Map<string, TicketChatHead>> {
  if (ids.length === 0) return new Map();
  const result = await tx.query(
    `SELECT t.id, t.ref, t.kind, t.status, (t.machine_running_at IS NOT NULL) AS running,
            array_remove(array_append(
              ARRAY(SELECT c.person_id FROM crew_member c WHERE c.ticket_id = t.id AND c.left_at IS NULL),
              t.lead_person_id), NULL) AS "onIt",
            t.assigned_to_person_id AS "assignedTo"
       FROM ticket t WHERE t.tenant_id = $1 AND t.id = ANY($2::uuid[])`,
    [tenantId, ids],
  );
  return new Map(
    result.rows.map((r) => [
      r.id as string,
      {
        ref: r.ref,
        kind: r.kind,
        status: r.status,
        running: r.running,
        assignedTo: r.assignedTo,
        onIt: r.onIt,
      } as TicketChatHead,
    ]),
  );
}
