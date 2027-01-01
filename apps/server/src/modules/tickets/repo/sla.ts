import type { PoolClient, QueryResult } from 'pg';
import { ACK_CLOCK_STOPS, type SlaPolicy } from '@uptimo/domain';
import { BREAKDOWN_CHANNELS } from '@uptimo/shared';

type Db = Pick<PoolClient, 'query'>;

export interface SlaTicketRow {
  id: string;
  kind: 'stopped' | 'support' | 'general';
  severity: SlaPolicy['severity'];
  status: 'open' | 'working' | 'waiting' | 'closed' | 'cancelled';
  reported_at: Date;
  closed_at: Date | null;
  raised_channel: string;
  /** Set on a follow-up task, which is no breakdown and runs no clock. */
  parent_id: string | null;
}

export async function ticketEventRows(tx: Db, ticketIds: string[]): Promise<QueryResult['rows']> {
  const events = await tx.query(
    `SELECT ticket_id, seq, type, at, login_id, acting_person_id, text, payload
     FROM ticket_event WHERE ticket_id = ANY($1::uuid[]) ORDER BY ticket_id, seq`,
    [ticketIds],
  );
  return events.rows;
}

export async function slaTicketRows(
  tx: Db,
  tenantId: string,
  ticketIds: string[],
): Promise<SlaTicketRow[]> {
  const tickets = await tx.query<SlaTicketRow>(
    `SELECT id, kind, severity, status, reported_at, closed_at, raised_channel, parent_id
     FROM ticket WHERE tenant_id = $1 AND id = ANY($2::uuid[])`,
    [tenantId, ticketIds],
  );
  return tickets.rows;
}

/** Row-lock a ticket for update; false when it does not exist for the tenant. */
export async function lockTicket(tx: Db, tenantId: string, ticketId: string): Promise<boolean> {
  const locked = await tx.query('SELECT id FROM ticket WHERE tenant_id=$1 AND id=$2 FOR UPDATE', [
    tenantId,
    ticketId,
  ]);
  return locked.rowCount === 1;
}

/** Only a live breakdown takes a clock; history and planned work (`pm`, `inspection`) never do. */
export async function slaCandidateIds(tx: Db, tenantId: string): Promise<string[]> {
  const candidates = await tx.query(
    'SELECT id FROM ticket WHERE tenant_id = $1 AND raised_channel = ANY($2::text[]) AND parent_id IS NULL ORDER BY id',
    [tenantId, [...BREAKDOWN_CHANNELS]],
  );
  return candidates.rows.map((row) => row.id as string);
}

/** Tickets still being worked: a live breakdown's clocks run and need checking. */
export async function slaActiveIds(tx: Db, tenantId: string): Promise<string[]> {
  const tickets = await tx.query<{ id: string }>(
    `SELECT id FROM ticket
       WHERE tenant_id=$1 AND raised_channel = ANY($2::text[]) AND parent_id IS NULL AND status IN ('open','working','waiting')
       ORDER BY id`,
    [tenantId, [...BREAKDOWN_CHANNELS]],
  );
  return tickets.rows.map((ticket) => ticket.id);
}

export interface AckFacts {
  id: string;
  status: string;
  assignedToPersonId: string | null;
  /** The acknowledge clock has stopped: someone started the ticket or acknowledged it. */
  clockStopped: boolean;
}

/**
 * What deciding whether to offer the Acknowledge button needs of each ticket, in one read: state, assignee, clock.
 * A handover starts the clock again, so only what happened since the last transfer stops it.
 */
export async function ticketAckFacts(
  tx: Db,
  tenantId: string,
  ticketIds: string[],
): Promise<AckFacts[]> {
  const { rows } = await tx.query(
    `SELECT t.id, t.status, t.assigned_to_person_id AS "assignedToPersonId",
            EXISTS (SELECT 1 FROM ticket_event e WHERE e.ticket_id = t.id AND e.tenant_id = t.tenant_id AND e.type = ANY($3::text[])
                      AND e.seq > COALESCE((SELECT MAX(x.seq) FROM ticket_event x WHERE x.ticket_id = t.id AND x.type = 'transfer'), -1)) AS "clockStopped"
       FROM ticket t WHERE t.tenant_id = $1 AND t.id = ANY($2::uuid[])
        AND t.raised_channel IS DISTINCT FROM 'task'`,
    [tenantId, ticketIds, ACK_CLOCK_STOPS],
  );
  return rows as AckFacts[];
}
