import type { PoolClient } from 'pg';
import type { Standing } from './rules.js';

type Db = Pick<PoolClient, 'query'>;

export type ThreadKind = 'room' | 'direct' | 'ticket' | 'machine';
export type WorkKind = 'ticket' | 'machine';

export interface ThreadRow {
  id: string;
  kind: ThreadKind;
  title: string | null;
  directKey: string | null;
  /** The ticket or machine a work chat is about (ADR 0156); null for rooms and direct chats. */
  workId: string | null;
  lastSeq: number;
  announce: boolean;
}

export interface ListedThread extends ThreadRow {
  muted: boolean;
  unread: number;
  lastBody: string | null;
  lastDeleted: boolean;
  lastAt: Date | null;
}

export interface MessageRow {
  id: string;
  seq: number;
  kind: 'text' | 'system';
  authorPersonId: string | null;
  body: string | null;
  payload: { mentions?: string[]; ticketEvent?: string; eventSeq?: number; eventPersonId?: string };
  editedAt: Date | null;
  deletedAt: Date | null;
  createdAt: Date;
  readBy: number;
  deliveredTo: number;
  recipients: number;
}

const THREAD = `t.id, t.kind, t.title, t.direct_key AS "directKey", COALESCE(t.ticket_id, t.machine_id) AS "workId",
  t.last_seq AS "lastSeq", t.announce`;
/** The kinds Chat shows. PM chats (0017) have no screen yet. */
const KINDS = `('room', 'direct', 'ticket', 'machine')`;
/**
 * From when a member sees messages: a room or direct chat from the moment they joined (ADR 0126); a ticket or
 * machine chat from its start, because joining it is just opening the page (ADR 0156).
 */
const SINCE = (member: string) =>
  `CASE WHEN t.kind IN ('ticket', 'machine') THEN 'epoch'::timestamptz ELSE ${member}.created_at END`;

/** Rooms and direct chats the person is in, newest activity first, with what they have not read. */
export async function selectThreads(tx: Db, personId: string): Promise<ListedThread[]> {
  const result = await tx.query(
    `SELECT ${THREAD}, m.muted, t.last_message_at AS "lastAt",
       (SELECT count(*)::int FROM message x
         WHERE x.thread_id = t.id AND x.seq > m.last_read_seq AND x.kind = 'text'
           AND x.deleted_at IS NULL AND x.created_at >= ${SINCE('m')}
           AND x.author_person_id IS DISTINCT FROM $1) AS unread,
       lm.body AS "lastBody", (lm.deleted_at IS NOT NULL) AS "lastDeleted"
       FROM thread_member m
       JOIN thread t ON t.id = m.thread_id AND t.tenant_id = m.tenant_id
       LEFT JOIN LATERAL (SELECT body, deleted_at FROM message x
                           WHERE x.thread_id = t.id AND x.kind = 'text' AND x.created_at >= ${SINCE('m')}
                           ORDER BY x.seq DESC LIMIT 1) lm ON true
      WHERE m.person_id = $1 AND t.kind IN ${KINDS} AND t.archived_at IS NULL
      ORDER BY t.last_message_at DESC NULLS LAST, t.created_at DESC`,
    [personId],
  );
  return result.rows as ListedThread[];
}

export async function selectThread(
  tx: Db,
  id: string,
  { lock = false }: { lock?: boolean } = {},
): Promise<ThreadRow | null> {
  const result = await tx.query(
    `SELECT ${THREAD} FROM thread t
      WHERE t.id = $1 AND t.kind IN ${KINDS} AND t.archived_at IS NULL ${lock ? 'FOR UPDATE OF t' : ''}`,
    [id],
  );
  return (result.rows[0] as ThreadRow | undefined) ?? null;
}

export async function selectStanding(
  tx: Db,
  threadId: string,
  personId: string,
): Promise<Standing | null> {
  const result = await tx.query(
    `SELECT m.role, m.last_read_seq AS "lastReadSeq", m.muted, ${SINCE('m')} AS "joinedAt"
       FROM thread_member m JOIN thread t ON t.id = m.thread_id
      WHERE m.thread_id = $1 AND m.person_id = $2`,
    [threadId, personId],
  );
  return (result.rows[0] as Standing | undefined) ?? null;
}

export async function insertThread(
  tx: Db,
  input: {
    tenantId: string;
    kind: 'room' | 'direct';
    title: string | null;
    directKey: string | null;
    by: string;
    announce?: boolean;
  },
): Promise<ThreadRow | null> {
  const result = await tx.query(
    `INSERT INTO thread AS t (tenant_id, kind, title, direct_key, created_by_person_id, announce)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (tenant_id, direct_key) WHERE direct_key IS NOT NULL DO NOTHING
     RETURNING ${THREAD}`,
    [input.tenantId, input.kind, input.title, input.directKey, input.by, input.announce ?? false],
  );
  return (result.rows[0] as ThreadRow | undefined) ?? null;
}

/** The chat of a ticket or a machine, made the first time anyone opens it (ADR 0156). */
export async function ensureWorkThread(
  tx: Db,
  input: { tenantId: string; kind: WorkKind; workId: string; by: string },
): Promise<ThreadRow> {
  const column = input.kind === 'ticket' ? 'ticket_id' : 'machine_id';
  await tx.query(
    `INSERT INTO thread (tenant_id, kind, ${column}, created_by_person_id) VALUES ($1, $2, $3, $4)
     ON CONFLICT (tenant_id, ${column}) WHERE ${column} IS NOT NULL DO NOTHING`,
    [input.tenantId, input.kind, input.workId, input.by],
  );
  const result = await tx.query(
    `SELECT ${THREAD} FROM thread t WHERE t.tenant_id = $1 AND t.${column} = $2`,
    [input.tenantId, input.workId],
  );
  return result.rows[0] as ThreadRow;
}

/** The chat of a ticket, if anyone has opened it yet. */
export async function ticketThreadId(
  tx: Db,
  tenantId: string,
  ticketId: string,
): Promise<string | null> {
  const result = await tx.query('SELECT id FROM thread WHERE tenant_id = $1 AND ticket_id = $2', [
    tenantId,
    ticketId,
  ]);
  return (result.rows[0]?.id as string | undefined) ?? null;
}

/** The newest ticket event a ticket's chat already tells (ADR 0160); -1 when none (events count from 0). */
export async function lastEventSeq(tx: Db, threadId: string): Promise<number> {
  const result = await tx.query(
    `SELECT COALESCE(max((payload->>'eventSeq')::int), -1) AS seq FROM message
      WHERE thread_id = $1 AND kind = 'system'`,
    [threadId],
  );
  return result.rows[0].seq as number;
}

/** One system line telling a ticket event, at the event's own time, by the person who did it. */
export async function insertEventLine(
  tx: Db,
  input: {
    tenantId: string;
    threadId: string;
    at: Date;
    by: string | null;
    event: string;
    eventSeq: number;
    text: string | null;
    /** Who an `assign` names (ADR 0162). */
    personId?: string | null;
  },
): Promise<void> {
  const next = await tx.query(
    `UPDATE thread SET last_seq = last_seq + 1, updated_at = now(),
            last_message_at = GREATEST(COALESCE(last_message_at, $2), $2)
      WHERE id = $1 RETURNING last_seq`,
    [input.threadId, input.at],
  );
  await tx.query(
    `INSERT INTO message (tenant_id, thread_id, seq, kind, author_person_id, body, payload, client_key, created_at)
     VALUES ($1, $2, $3, 'system', $4, $5, $6, $7, $8)
     ON CONFLICT (tenant_id, thread_id, client_key) DO NOTHING`,
    [
      input.tenantId,
      input.threadId,
      next.rows[0].last_seq,
      input.by,
      input.text,
      JSON.stringify({
        ticketEvent: input.event,
        eventSeq: input.eventSeq,
        ...(input.personId ? { eventPersonId: input.personId } : {}),
      }),
      `ticket-event:${input.eventSeq}`,
      input.at,
    ],
  );
}

export async function selectDirect(tx: Db, directKey: string): Promise<ThreadRow | null> {
  const result = await tx.query(`SELECT ${THREAD} FROM thread t WHERE t.direct_key = $1`, [
    directKey,
  ]);
  return (result.rows[0] as ThreadRow | undefined) ?? null;
}

export async function insertMember(
  tx: Db,
  input: { tenantId: string; threadId: string; personId: string; role: 'member' | 'admin' },
): Promise<boolean> {
  const result = await tx.query(
    `INSERT INTO thread_member (tenant_id, thread_id, person_id, role) VALUES ($1, $2, $3, $4)
     ON CONFLICT (tenant_id, thread_id, person_id) DO NOTHING`,
    [input.tenantId, input.threadId, input.personId, input.role],
  );
  return (result.rowCount ?? 0) > 0;
}

export async function deleteMember(tx: Db, threadId: string, personId: string): Promise<void> {
  await tx.query('DELETE FROM thread_member WHERE thread_id = $1 AND person_id = $2', [
    threadId,
    personId,
  ]);
}

export async function selectMembers(
  tx: Db,
  threadId: string,
): Promise<{ personId: string; role: 'member' | 'admin' }[]> {
  const result = await tx.query(
    `SELECT person_id AS "personId", role FROM thread_member WHERE thread_id = $1 ORDER BY created_at, person_id`,
    [threadId],
  );
  return result.rows;
}

/** Each member and whether they muted the chat: who a new message's phone push may go to (ADR 0155). */
export async function selectMuted(
  tx: Db,
  threadId: string,
): Promise<{ personId: string; muted: boolean }[]> {
  const result = await tx.query(
    `SELECT person_id AS "personId", muted FROM thread_member WHERE thread_id = $1 ORDER BY person_id`,
    [threadId],
  );
  return result.rows;
}

const MESSAGE = `m.id, m.seq, m.kind, m.author_person_id AS "authorPersonId", m.body, m.payload,
  m.edited_at AS "editedAt", m.deleted_at AS "deletedAt", m.created_at AS "createdAt",
  (SELECT count(*)::int FROM thread_member tm WHERE tm.thread_id = m.thread_id
     AND tm.person_id IS DISTINCT FROM m.author_person_id AND tm.last_read_seq >= m.seq) AS "readBy",
  (SELECT count(*)::int FROM thread_member tm WHERE tm.thread_id = m.thread_id
     AND tm.person_id IS DISTINCT FROM m.author_person_id
     AND GREATEST(tm.last_delivered_seq, tm.last_read_seq) >= m.seq) AS "deliveredTo",
  (SELECT count(*)::int FROM thread_member tm WHERE tm.thread_id = m.thread_id
     AND tm.person_id IS DISTINCT FROM m.author_person_id) AS recipients`;

/** The newest messages the reader may see (none from before they joined), oldest first. */
export async function selectMessages(
  tx: Db,
  input: { threadId: string; since: Date; limit: number },
): Promise<MessageRow[]> {
  const result = await tx.query(
    `SELECT * FROM (SELECT ${MESSAGE} FROM message m
       WHERE m.thread_id = $1 AND m.created_at >= $2 ORDER BY m.seq DESC LIMIT $3) newest ORDER BY seq`,
    [input.threadId, input.since, input.limit],
  );
  return result.rows as MessageRow[];
}

export async function selectMessage(
  tx: Db,
  threadId: string,
  id: string,
): Promise<MessageRow | null> {
  const result = await tx.query(
    `SELECT ${MESSAGE} FROM message m WHERE m.thread_id = $1 AND m.id = $2`,
    [threadId, id],
  );
  return (result.rows[0] as MessageRow | undefined) ?? null;
}

export async function selectByKey(
  tx: Db,
  threadId: string,
  key: string,
): Promise<MessageRow | null> {
  const result = await tx.query(
    `SELECT ${MESSAGE} FROM message m WHERE m.thread_id = $1 AND m.client_key = $2`,
    [threadId, key],
  );
  return (result.rows[0] as MessageRow | undefined) ?? null;
}

/** The next number of the thread (the caller holds the thread row's lock), then the message under it. */
export async function insertMessage(
  tx: Db,
  input: {
    tenantId: string;
    threadId: string;
    authorId: string;
    loginId: string;
    body: string | null;
    mentions: string[];
    key: string;
  },
): Promise<string> {
  const next = await tx.query(
    `UPDATE thread SET last_seq = last_seq + 1, last_message_at = now(), updated_at = now()
      WHERE id = $1 RETURNING last_seq`,
    [input.threadId],
  );
  const seq = next.rows[0].last_seq as number;
  const row = await tx.query(
    `INSERT INTO message (tenant_id, thread_id, seq, kind, author_person_id, login_id, body, payload, client_key)
     VALUES ($1, $2, $3, 'text', $4, $5, $6, $7, $8) RETURNING id`,
    [
      input.tenantId,
      input.threadId,
      seq,
      input.authorId,
      input.loginId,
      input.body,
      JSON.stringify({ mentions: input.mentions }),
      input.key,
    ],
  );
  return row.rows[0].id as string;
}

export async function updateBody(tx: Db, id: string, body: string): Promise<void> {
  await tx.query(
    'UPDATE message SET body = $2, edited_at = now(), updated_at = now() WHERE id = $1',
    [id, body],
  );
}

/** A withdrawal blanks the text and its mentions; the row stays so numbering and unread counts hold. */
export async function blankMessage(tx: Db, id: string): Promise<void> {
  await tx.query(
    `UPDATE message SET body = NULL, payload = '{}', deleted_at = now(), updated_at = now() WHERE id = $1`,
    [id],
  );
}

export async function markRead(
  tx: Db,
  threadId: string,
  personId: string,
  seq: number,
): Promise<void> {
  await tx.query(
    `UPDATE thread_member SET last_read_seq = GREATEST(last_read_seq, LEAST($3, (SELECT last_seq FROM thread WHERE id = $1))),
       updated_at = now() WHERE thread_id = $1 AND person_id = $2`,
    [threadId, personId, seq],
  );
}

export async function setMuted(
  tx: Db,
  threadId: string,
  personId: string,
  muted: boolean,
): Promise<void> {
  await tx.query(
    'UPDATE thread_member SET muted = $3, updated_at = now() WHERE thread_id = $1 AND person_id = $2',
    [threadId, personId, muted],
  );
}

export async function setAnnounce(tx: Db, threadId: string, announce: boolean): Promise<void> {
  await tx.query('UPDATE thread SET announce = $2, updated_at = now() WHERE id = $1', [
    threadId,
    announce,
  ]);
}

/** Every chat of this person marked as received up to its newest message; returns the chats whose mark moved. */
export async function markDelivered(tx: Db, personId: string): Promise<string[]> {
  const result = await tx.query(
    `UPDATE thread_member tm SET last_delivered_seq = t.last_seq, updated_at = now()
       FROM thread t
      WHERE t.id = tm.thread_id AND tm.person_id = $1 AND t.kind IN ${KINDS}
        AND tm.last_delivered_seq < t.last_seq
      RETURNING tm.thread_id AS "threadId"`,
    [personId],
  );
  return result.rows.map((r: { threadId: string }) => r.threadId);
}
