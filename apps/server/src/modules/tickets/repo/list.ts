import type { PoolClient, QueryResult } from 'pg';
import { seesAllNeedReport, type Role } from '@uptimo/domain';
import { PLANNED_CHANNELS } from '@uptimo/shared';
import { TICKET_COLUMNS } from './ticket.js';

type Db = Pick<PoolClient, 'query'>;
type Rows = QueryResult['rows'];

export interface ListFilters {
  statuses: string[] | null;
  kinds: string[] | null;
  /** The channel a ticket was raised through (`pm` is the technician's PM job list, 49c). */
  channels?: string[] | null;
  machineId?: string;
  personId?: string;
  raisedBy?: string;
  from?: string;
  to?: string;
  /** Tickets not yet closed or cancelled, and those closed or cancelled at or after this. */
  since?: string;
  cursor: { updatedAt: string; id: string } | null;
  limit: number;
}

export async function selectTicketPage(
  tx: Db,
  tenantId: string,
  filters: ListFilters,
): Promise<Rows> {
  const where = ['tenant_id = $1'];
  const params: unknown[] = [tenantId];
  let n = 1;
  const place = (value: unknown): string => {
    n += 1;
    params.push(value);
    return `$${n}`;
  };

  if (filters.statuses) where.push(`status = ANY(${place(filters.statuses)})`);
  if (filters.kinds) where.push(`kind = ANY(${place(filters.kinds)})`);
  if (filters.channels) where.push(`raised_channel = ANY(${place(filters.channels)})`);
  if (filters.machineId) where.push(`machine_id = ${place(filters.machineId)}`);
  if (filters.personId) {
    const ph = place(filters.personId);
    where.push(
      `(lead_person_id = ${ph} OR EXISTS (SELECT 1 FROM crew_member cm WHERE cm.ticket_id = ticket.id AND cm.person_id = ${ph} AND cm.left_at IS NULL))`,
    );
  }
  if (filters.raisedBy) {
    // My complaints (Bhaven's 22 Dec note D11): what this person reported, and the follow-up tasks left behind it once
    // they are done and wait for this person's OK, so production answers them where it answers its own tickets.
    // Planned work is not a complaint: whoever starts a PM is written as its reporter, and it has its own list.
    const ph = place(filters.raisedBy);
    where.push(`raised_channel <> ALL(${place([...PLANNED_CHANNELS])})`);
    where.push(`(reported_by_person_id = ${ph} OR (parent_id IS NOT NULL
      AND EXISTS (SELECT 1 FROM ticket p WHERE p.tenant_id = ticket.tenant_id AND p.id = ticket.parent_id
        AND p.reported_by_person_id = ${ph})
      AND EXISTS (SELECT 1 FROM ticket_event c WHERE c.tenant_id = ticket.tenant_id AND c.ticket_id = ticket.id
        AND c.type = 'close' AND c.payload->>'handbackRequested' = 'true')))`);
  }
  if (filters.from) where.push(`reported_at >= ${place(filters.from)}::timestamptz`);
  if (filters.to) where.push(`reported_at < ${place(filters.to)}::timestamptz`);
  if (filters.since) {
    where.push(
      `((closed_at IS NULL AND cancelled_at IS NULL) OR COALESCE(cancelled_at, closed_at) >= ${place(filters.since)}::timestamptz)`,
    );
  }
  if (filters.cursor) {
    where.push(
      `(updated_at, id) < (${place(filters.cursor.updatedAt)}::timestamptz, ${place(filters.cursor.id)}::uuid)`,
    );
  }

  const text = `SELECT ${TICKET_COLUMNS}, updated_at::text AS updated_at_cursor FROM ticket WHERE ${where.join(
    ' AND ',
  )} ORDER BY updated_at DESC, id DESC LIMIT ${place(filters.limit + 1)}`;
  return (await tx.query(text, params)).rows;
}

export async function segmentRowsFor(tx: Db, tenantId: string, ticketIds: string[]): Promise<Rows> {
  return (
    await tx.query(
      'SELECT ticket_id, person_id, role, started_at, ended_at FROM work_segment WHERE tenant_id = $1 AND ticket_id = ANY($2::uuid[])',
      [tenantId, ticketIds],
    )
  ).rows;
}

/** Closed `no_report` tickets from the last 7 days, scoped to the acting person (or all for management). */
export async function needReportRows(
  tx: Db,
  tenantId: string,
  actor: { personId: string | null; role: string; grants?: readonly string[] | null },
): Promise<Rows> {
  const actingPersonId = actor.personId;
  const seesAll = seesAllNeedReport({ role: actor.role as Role, grants: actor.grants });
  // no person to scope to and no right to see them all: nothing, never everyone's
  if (!seesAll && !actingPersonId) return [];
  const params: unknown[] = [tenantId];
  let where =
    "tenant_id = $1 AND status = 'closed' AND close_kind = 'no_report' AND closed_at > now() - interval '7 days'";
  if (!seesAll && actingPersonId) {
    params.push(actingPersonId);
    where +=
      ' AND (closed_by_person_id = $2 OR lead_person_id = $2 OR EXISTS (SELECT 1 FROM crew_member cm WHERE cm.ticket_id = ticket.id AND cm.person_id = $2 AND cm.left_at IS NULL))';
  }
  return (
    await tx.query(
      `SELECT ${TICKET_COLUMNS} FROM ticket WHERE ${where} ORDER BY closed_at DESC`,
      params,
    )
  ).rows;
}

export async function ticketRowById(
  tx: Db,
  tenantId: string,
  ticketId: string,
): Promise<Rows[number]> {
  return (
    await tx.query(`SELECT ${TICKET_COLUMNS} FROM ticket WHERE id = $1 AND tenant_id = $2`, [
      ticketId,
      tenantId,
    ])
  ).rows[0];
}

export async function openTicketRows(tx: Db, tenantId: string): Promise<Rows> {
  return (
    await tx.query(
      `SELECT ${TICKET_COLUMNS} FROM ticket WHERE tenant_id = $1 AND status IN ('open', 'working', 'waiting') ORDER BY reported_at DESC`,
      [tenantId],
    )
  ).rows;
}

/** The open stopped/support ticket already on the machine, if any. */
export async function openTicketOn(
  tx: Db,
  tenantId: string,
  machineId: string,
): Promise<{ id: string; ref: string; reportedAt: Date } | undefined> {
  const row = (
    await tx.query(
      "SELECT id, ref, reported_at FROM ticket WHERE tenant_id = $1 AND machine_id = $2 AND kind <> 'general' AND status NOT IN ('closed', 'cancelled') LIMIT 1",
      [tenantId, machineId],
    )
  ).rows[0];
  return (
    row && { id: row.id as string, ref: row.ref as string, reportedAt: row.reported_at as Date }
  );
}

export async function openDuplicateId(
  tx: Db,
  tenantId: string,
  machineId: string,
): Promise<string | undefined> {
  return (await openTicketOn(tx, tenantId, machineId))?.id;
}

/** Another breakdown of the machine (any status but cancelled) that overlaps `from` to `to`; touching ends do not. */
export async function overlappingBreakdownId(
  tx: Db,
  tenantId: string,
  query: { machineId: string; from: Date; to: Date },
): Promise<string | undefined> {
  const row = (
    await tx.query(
      `SELECT id FROM ticket WHERE tenant_id = $1 AND machine_id = $2 AND kind <> 'general' AND status <> 'cancelled'
         AND reported_at < $4 AND (closed_at IS NULL OR closed_at > $3) LIMIT 1`,
      [tenantId, query.machineId, query.from, query.to],
    )
  ).rows[0];
  return row?.id;
}

/** Any ticket still active on the machine, whatever its kind: a machine with one cannot be switched off. */
export async function activeTicketId(
  tx: Db,
  tenantId: string,
  machineId: string,
): Promise<string | undefined> {
  const row = (
    await tx.query(
      "SELECT id FROM ticket WHERE tenant_id = $1 AND machine_id = $2 AND status NOT IN ('closed', 'cancelled') LIMIT 1",
      [tenantId, machineId],
    )
  ).rows[0];
  return row?.id;
}
