import type { PoolClient } from 'pg';

type Db = Pick<PoolClient, 'query'>;
type Row = Record<string, unknown>;

/** Today's date in the plant's time zone, `YYYY-MM-DD`: a task is overdue once its expected date is before it. */
export async function plantToday(tx: Db, timeZone: string): Promise<string> {
  const row = (
    await tx.query("SELECT to_char(now() AT TIME ZONE $1, 'YYYY-MM-DD') AS today", [timeZone])
  ).rows[0];
  return row.today as string;
}

/** Points a freshly raised ticket back at the breakdown it was left from. */
export async function linkTask(
  tx: Db,
  link: {
    ticketId: string;
    parentId: string;
    reasonCode: string | null;
    expectedOn: string | null;
  },
): Promise<void> {
  await tx.query(
    'UPDATE ticket SET parent_id = $2, task_reason = $3, task_expected_on = $4 WHERE id = $1',
    [link.ticketId, link.parentId, link.reasonCode, link.expectedOn],
  );
}

/**
 * Writes a `task` line on the parent's history, numbered after what it already holds. The parent is locked for the
 * numbering, so two tasks closing at once cannot take the same number. Returns the new last sequence number.
 */
export async function appendParentEvent(
  tx: Db,
  line: {
    tenantId: string;
    parentId: string;
    key: string;
    at: Date;
    loginId: string;
    actingPersonId: string | null;
    text: string;
    reasonCode: string | null;
    task: Record<string, unknown>;
  },
): Promise<number> {
  const seq =
    Number(
      (
        await tx.query(
          'SELECT last_event_seq FROM ticket WHERE id = $1 AND tenant_id = $2 FOR UPDATE',
          [line.parentId, line.tenantId],
        )
      ).rows[0].last_event_seq,
    ) + 1;
  await tx.query(
    `INSERT INTO ticket_event (tenant_id, ticket_id, seq, type, idempotency_key, at, login_id, acting_person_id, text, payload)
     VALUES ($1, $2, $3, 'task', $4, $5, $6, $7, $8, $9)`,
    [
      line.tenantId,
      line.parentId,
      seq,
      line.key,
      line.at,
      line.loginId,
      line.actingPersonId,
      line.text,
      JSON.stringify({ reason: line.reasonCode, task: line.task }),
    ],
  );
  await tx.query('UPDATE ticket SET last_event_seq = $2 WHERE id = $1', [line.parentId, seq]);
  return seq;
}

/** The tasks left from a ticket, oldest reference first; cancelled ones are not part of the follow-up. */
export async function taskRowsOf(tx: Db, tenantId: string, parentId: string): Promise<Row[]> {
  return (
    await tx.query(
      `SELECT t.id, t.ref, t.status, t.problem, t.task_reason, t.task_expected_on::text AS task_expected_on,
              t.task_down_min, t.lead_person_id, t.closed_at, t.closed_by_person_id,
              asked.seq IS NOT NULL AS signoff_asked, answer.type AS signoff_answer,
              answer.acting_person_id AS signoff_by, answer.at AS signoff_at
         FROM ticket t
         -- production's OK on a done task (D11): the latest close that asked, and the first answer after it
         LEFT JOIN LATERAL (
           SELECT c.seq FROM ticket_event c
            WHERE c.tenant_id = t.tenant_id AND c.ticket_id = t.id AND c.type = 'close'
              AND c.payload->>'handbackRequested' = 'true'
            ORDER BY c.seq DESC LIMIT 1) asked ON true
         LEFT JOIN LATERAL (
           SELECT a.type, a.acting_person_id, a.at FROM ticket_event a
            WHERE a.tenant_id = t.tenant_id AND a.ticket_id = t.id AND a.seq > asked.seq
              AND a.type IN ('handback_confirm', 'handback_dispute')
            ORDER BY a.seq LIMIT 1) answer ON true
         WHERE t.tenant_id = $1 AND t.parent_id = $2 AND t.status <> 'cancelled' ORDER BY t.ref`,
      [tenantId, parentId],
    )
  ).rows;
}

export async function parentOf(
  tx: Db,
  tenantId: string,
  parentId: string | null,
): Promise<{ id: string; ref: string } | null> {
  if (!parentId) return null;
  const row = (
    await tx.query('SELECT id, ref FROM ticket WHERE id = $1 AND tenant_id = $2', [
      parentId,
      tenantId,
    ])
  ).rows[0];
  return row ? { id: row.id as string, ref: row.ref as string } : null;
}

/** Whether a task was kept internal: read from the line its parent got when it was left (Bhaven's note D9). */
const INTERNAL = `EXISTS (SELECT 1 FROM ticket_event e
   WHERE e.tenant_id = t.tenant_id AND e.ticket_id = t.parent_id AND e.type = 'task'
     AND e.payload->'task'->>'id' = t.id::text AND e.payload->'task'->>'internal' = 'true')`;

/** Whether this task was kept internal by maintenance when it was left (Bhaven's note D9). */
export async function isInternalTask(tx: Db, tenantId: string, taskId: string): Promise<boolean> {
  const res = await tx.query(
    `SELECT ${INTERNAL} AS internal FROM ticket t WHERE t.tenant_id = $1 AND t.id = $2`,
    [tenantId, taskId],
  );
  return (res.rows[0] as { internal?: boolean } | undefined)?.internal === true;
}

/** The follow-up tasks left on any of `parentIds`, oldest first, cancelled ones left out; for list rows. */
export async function followUpRowsOf(
  tx: Db,
  tenantId: string,
  parentIds: string[],
): Promise<Row[]> {
  if (parentIds.length === 0) return [];
  return (
    await tx.query(
      `SELECT t.id, t.ref, t.parent_id, t.status, t.problem, t.task_expected_on::text AS task_expected_on,
              t.reported_at, t.closed_at, ${INTERNAL} AS internal
         FROM ticket t
        WHERE t.tenant_id = $1 AND t.parent_id = ANY($2::uuid[]) AND t.status <> 'cancelled'
        ORDER BY t.reported_at, t.ref`,
      [tenantId, parentIds],
    )
  ).rows;
}
