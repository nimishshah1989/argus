import type { PoolClient } from 'pg';
import {
  directKey,
  type ChatPeopleReply,
  type Message,
  type MessageSend,
  type MessagesReply,
  type RoomCreate,
  type ThreadSummary,
  type ThreadsReply,
} from '@uptimo/shared';
import { refuse, type Refusal } from '../../kernel/index.js';
import { attachmentsOf, blankAttachments } from '../files/index.js';
import { listPeople, peopleByIds } from '../identity/index.js';
import { audit } from '../ops/index.js';
import type { LiveKind, Outbox } from './live.js';
import { pushNewMessage } from './push.js';
import * as repo from './repo.js';
import { mayEdit, mayManageMembers, mayWithdraw, preview, type Standing } from './rules.js';

/** Who is asking: the plant, the login (for the audit line), the person acting and whether they manage rooms. */
export interface Reader {
  tenantId: string;
  loginId: string;
  personId: string;
  isAdmin: boolean;
  canManage: boolean;
  supportGrantId?: string | null;
  /** Live events this request raised; the route sends them once the transaction has committed (ADR 0128). */
  outbox: Outbox;
}

/** Queues a live event for everyone in the chat. */
export async function tell(tx: PoolClient, reader: Reader, threadId: string, kind: LiveKind) {
  const members = await repo.selectMembers(tx, threadId);
  reader.outbox.add(
    members.map((m) => m.personId),
    { kind, threadId },
  );
}

export type Outcome<T> = { ok: T } | { refusal: Refusal };
export const notFound = (): Outcome<never> => ({
  refusal: refuse(404, 'not_found', 'Unknown conversation', 'id'),
});
export const forbidden = (text: string): Outcome<never> => ({
  refusal: refuse(403, 'forbidden', text),
});
export const invalid = (text: string, field: string): Outcome<never> => ({
  refusal: refuse(422, 'validation', text, field),
});

const LIMIT = 100;

async function titles(
  tx: PoolClient,
  rows: repo.ThreadRow[],
  reader: Reader,
): Promise<Map<string, string>> {
  const others = new Set<string>();
  for (const row of rows) {
    if (row.directKey)
      for (const id of row.directKey.split(':')) if (id !== reader.personId) others.add(id);
  }
  const names = new Map(
    (await peopleByIds(tx, reader.tenantId, [...others])).map((p) => [p.id, p.name]),
  );
  return new Map(
    rows.map((row) => {
      const other = row.directKey?.split(':').find((id) => id !== reader.personId);
      return [row.id, row.title ?? (other ? names.get(other) : undefined) ?? 'Chat'];
    }),
  );
}

function summary(row: repo.ListedThread, title: string): ThreadSummary {
  return {
    id: row.id,
    kind: row.kind,
    title,
    unread: row.unread,
    muted: row.muted,
    announce: row.announce,
    lastBody: preview(row.lastBody, row.lastDeleted),
    lastAt: row.lastAt ? row.lastAt.toISOString() : null,
  };
}

async function summaries(tx: PoolClient, reader: Reader): Promise<ThreadSummary[]> {
  const rows = await repo.selectThreads(tx, reader.personId);
  const named = await titles(tx, rows, reader);
  return rows.map((row) => summary(row, named.get(row.id) ?? 'Chat'));
}

export const summaryOf = async (
  tx: PoolClient,
  reader: Reader,
  id: string,
): Promise<ThreadSummary> =>
  (await summaries(tx, reader)).find((s) => s.id === id) as ThreadSummary;

/** `GET /conversation/threads`. */
export async function listChats(tx: PoolClient, reader: Reader): Promise<ThreadsReply> {
  return { canCreateRoom: reader.canManage, threads: await summaries(tx, reader) };
}

/** `GET /conversation/people`: everyone active but the reader. */
export async function chatPeople(tx: PoolClient, reader: Reader): Promise<ChatPeopleReply> {
  const rows = (await listPeople(tx)) as { id: string; name: string; active: boolean }[];
  return {
    people: rows
      .filter((p) => p.active && p.id !== reader.personId)
      .map((p) => ({ id: p.id, name: p.name })),
  };
}

export async function activeIds(tx: PoolClient, ids: string[]): Promise<Set<string>> {
  const rows = (await listPeople(tx)) as { id: string; active: boolean }[];
  return new Set(rows.filter((p) => p.active && ids.includes(p.id)).map((p) => p.id));
}

/** `POST /conversation/rooms`: made by whoever holds `conversation.manage`, who becomes its admin. */
export async function createRoom(
  tx: PoolClient,
  reader: Reader,
  input: RoomCreate,
): Promise<Outcome<ThreadSummary>> {
  if (!reader.canManage) return forbidden('Only an admin makes a room');
  const wanted = [...new Set(input.memberIds.filter((id) => id !== reader.personId))];
  const active = await activeIds(tx, wanted);
  if (wanted.some((id) => !active.has(id)))
    return invalid('Someone in this list is not at this plant', 'memberIds');
  const thread = await repo.insertThread(tx, {
    tenantId: reader.tenantId,
    kind: 'room',
    title: input.title,
    directKey: null,
    by: reader.personId,
    announce: input.announce ?? false,
  });
  if (!thread) return notFound();
  const base = { tenantId: reader.tenantId, threadId: thread.id };
  await repo.insertMember(tx, { ...base, personId: reader.personId, role: 'admin' });
  for (const personId of wanted) await repo.insertMember(tx, { ...base, personId, role: 'member' });
  await record(tx, reader, {
    action: 'conversation.room_create',
    threadId: thread.id,
    after: { members: wanted.length + 1 },
  });
  await tell(tx, reader, thread.id, 'thread');
  return { ok: await summaryOf(tx, reader, thread.id) };
}

/** `PUT /conversation/direct/:personId`: the one chat of these two people, made on first use. */
export async function openDirect(
  tx: PoolClient,
  reader: Reader,
  otherId: string,
): Promise<Outcome<ThreadSummary>> {
  if (otherId === reader.personId) return invalid('Choose someone else', 'personId');
  if (!(await activeIds(tx, [otherId])).has(otherId)) return notFound();
  const key = directKey(reader.personId, otherId);
  const made = await repo.insertThread(tx, {
    tenantId: reader.tenantId,
    kind: 'direct',
    title: null,
    directKey: key,
    by: reader.personId,
  });
  const thread = made ?? (await repo.selectDirect(tx, key));
  if (!thread) return notFound();
  const base = { tenantId: reader.tenantId, threadId: thread.id, role: 'member' as const };
  await repo.insertMember(tx, { ...base, personId: reader.personId });
  await repo.insertMember(tx, { ...base, personId: otherId });
  return { ok: await summaryOf(tx, reader, thread.id) };
}

/** In an announcement room only its managers post (ADR 0127); everywhere else every member does. */
export const mayPost = (found: { thread: repo.ThreadRow; standing: Standing }, reader: Reader) =>
  !found.thread.announce || mayManageMembers(found.standing, reader.canManage);

export const notPoster = (): Outcome<never> => forbidden("Only the room's admins post here");

/** The thread and the reader's standing in it, or a 404: a thread you are not in does not exist for you. */
export async function open(tx: PoolClient, reader: Reader, id: string, lock = false) {
  const thread = await repo.selectThread(tx, id, { lock });
  const standing = thread ? await repo.selectStanding(tx, id, reader.personId) : null;
  return thread && standing ? { thread, standing } : null;
}

async function shape(tx: PoolClient, rows: repo.MessageRow[], reader: Reader): Promise<Message[]> {
  const ids = [
    ...new Set(rows.map((r) => r.authorPersonId).filter((id): id is string => id !== null)),
  ];
  const names = new Map((await peopleByIds(tx, reader.tenantId, ids)).map((p) => [p.id, p.name]));
  const files = new Map<string, Message['files']>();
  for (const { messageId, ...file } of await attachmentsOf(
    tx,
    rows.map((r) => r.id),
  ))
    files.set(messageId, [...(files.get(messageId) ?? []), file]);
  return rows.map((r) => ({
    id: r.id,
    seq: r.seq,
    kind: r.kind,
    authorPersonId: r.authorPersonId,
    authorName: r.authorPersonId ? (names.get(r.authorPersonId) ?? null) : null,
    body: r.deletedAt ? null : r.body,
    edited: r.editedAt !== null,
    deleted: r.deletedAt !== null,
    mentions: r.deletedAt ? [] : (r.payload.mentions ?? []),
    createdAt: r.createdAt.toISOString(),
    readBy: r.readBy,
    deliveredTo: r.deliveredTo,
    recipients: r.recipients,
    files: r.deletedAt ? [] : (files.get(r.id) ?? []),
  }));
}

/** `GET /conversation/threads/:id/messages`: the newest 100 the reader may see, with who has read each. */
export async function readMessages(
  tx: PoolClient,
  reader: Reader,
  id: string,
): Promise<Outcome<MessagesReply>> {
  const found = await open(tx, reader, id);
  if (!found) return notFound();
  const rows = await repo.selectMessages(tx, {
    threadId: id,
    since: found.standing.joinedAt,
    limit: LIMIT,
  });
  const head = await summaryOf(tx, reader, id);
  return {
    ok: {
      thread: {
        ...head,
        lastReadSeq: found.standing.lastReadSeq,
        canPost: mayPost(found, reader),
        canManage:
          found.thread.kind === 'room' && mayManageMembers(found.standing, reader.canManage),
      },
      messages: await shape(tx, rows, reader),
    },
  };
}

export async function oneMessage(
  tx: PoolClient,
  reader: Reader,
  threadId: string,
  id: string,
): Promise<Message> {
  const row = (await repo.selectMessage(tx, threadId, id)) as repo.MessageRow;
  return (await shape(tx, [row], reader))[0] as Message;
}

/** `POST /conversation/threads/:id/messages`: stored once however often a weak signal sends it. */
export async function sendMessage(
  tx: PoolClient,
  reader: Reader,
  id: string,
  input: MessageSend,
): Promise<Outcome<Message>> {
  const found = await open(tx, reader, id, true);
  if (!found) return notFound();
  if (!mayPost(found, reader)) return notPoster();
  const again = await repo.selectByKey(tx, id, input.clientKey);
  if (again) return { ok: await oneMessage(tx, reader, id, again.id) };
  const mentions = [...new Set(input.mentions ?? [])];
  const members = new Set((await repo.selectMembers(tx, id)).map((m) => m.personId));
  if (mentions.some((m) => !members.has(m)))
    return invalid('Mention only people in this chat', 'mentions');
  const messageId = await repo.insertMessage(tx, {
    tenantId: reader.tenantId,
    threadId: id,
    authorId: reader.personId,
    loginId: reader.loginId,
    body: input.body,
    mentions,
    key: input.clientKey,
  });
  const seq = (await repo.selectMessage(tx, id, messageId))?.seq ?? 0;
  await repo.markRead(tx, id, reader.personId, seq);
  await tell(tx, reader, id, 'message');
  await pushNewMessage(tx, reader, id, { mentions });
  return { ok: await oneMessage(tx, reader, id, messageId) };
}

async function ownMessage(tx: PoolClient, reader: Reader, id: string, messageId: string) {
  const found = await open(tx, reader, id);
  const row = found ? await repo.selectMessage(tx, id, messageId) : null;
  return found && row ? { found, row } : null;
}

const authored = (row: repo.MessageRow) => ({
  authorPersonId: row.authorPersonId,
  kind: row.kind,
  deleted: row.deletedAt !== null,
  createdAt: row.createdAt,
});

/** `PUT .../messages/:messageId`: the author edits for 15 minutes; the screen shows "edited". */
export async function editMessage(
  tx: PoolClient,
  reader: Reader,
  ids: { thread: string; message: string },
  body: string,
): Promise<Outcome<Message>> {
  const own = await ownMessage(tx, reader, ids.thread, ids.message);
  if (!own) return notFound();
  if (own.row.body === null) return forbidden('A photo or file cannot be edited');
  if (!mayEdit(authored(own.row), reader.personId, new Date()))
    return forbidden('This message can no longer be edited');
  await repo.updateBody(tx, ids.message, body);
  await tell(tx, reader, ids.thread, 'message');
  return { ok: await oneMessage(tx, reader, ids.thread, ids.message) };
}

/** `DELETE .../messages/:messageId`: a withdrawal, audited without the text. */
export async function withdrawMessage(
  tx: PoolClient,
  reader: Reader,
  ids: { thread: string; message: string },
): Promise<Outcome<Message>> {
  const own = await ownMessage(tx, reader, ids.thread, ids.message);
  if (!own) return notFound();
  const allowed = mayWithdraw(authored(own.row), {
    personId: reader.personId,
    isAdmin: reader.isAdmin,
    now: new Date(),
  });
  if (!allowed) return forbidden('This message can no longer be withdrawn');
  await repo.blankMessage(tx, ids.message);
  await blankAttachments(tx, ids.message);
  await tell(tx, reader, ids.thread, 'message');
  await record(tx, reader, {
    action: 'conversation.withdraw',
    threadId: ids.thread,
    after: { messageId: ids.message },
  });
  return { ok: await oneMessage(tx, reader, ids.thread, ids.message) };
}

/** `PUT .../read`. */
export async function readUpTo(
  tx: PoolClient,
  reader: Reader,
  id: string,
  seq: number,
): Promise<Outcome<ThreadSummary>> {
  if (!(await open(tx, reader, id))) return notFound();
  await repo.markRead(tx, id, reader.personId, seq);
  await tell(tx, reader, id, 'read');
  return { ok: await summaryOf(tx, reader, id) };
}

/** `PUT .../mute`. */
export async function mute(
  tx: PoolClient,
  reader: Reader,
  id: string,
  muted: boolean,
): Promise<Outcome<ThreadSummary>> {
  if (!(await open(tx, reader, id))) return notFound();
  await repo.setMuted(tx, id, reader.personId, muted);
  return { ok: await summaryOf(tx, reader, id) };
}

/** An audit line names the actor, the thread and ids; never a message text or a name. */
export async function record(
  tx: PoolClient,
  reader: Reader,
  { action, threadId, after }: { action: string; threadId: string; after: Record<string, unknown> },
) {
  await audit.record(tx, {
    tenantId: reader.tenantId,
    loginId: reader.loginId,
    supportGrantId: reader.supportGrantId,
    action,
    entity: 'thread',
    entityId: threadId,
    before: null,
    after,
  });
}

/** `PUT /conversation/delivered`: the phone has every chat up to now; senders' ticks move to "Delivered" (ADR 0128). */
export async function delivered(
  tx: PoolClient,
  reader: Reader,
): Promise<Outcome<{ chats: number }>> {
  const moved = await repo.markDelivered(tx, reader.personId);
  for (const threadId of moved) await tell(tx, reader, threadId, 'read');
  return { ok: { chats: moved.length } };
}

/**
 * `PUT .../typing` (ADR 0129): the phone says its person is typing, at most every few seconds. Nothing is stored; the
 * chat's other members are told at once. A chat the reader can't post in refuses it.
 */
export async function typing(
  tx: PoolClient,
  reader: Reader,
  id: string,
): Promise<Outcome<{ told: number }>> {
  const found = await open(tx, reader, id);
  if (!found) return notFound();
  if (!mayPost(found, reader)) return notPoster();
  const others = (await repo.selectMembers(tx, id))
    .map((m) => m.personId)
    .filter((p) => p !== reader.personId);
  reader.outbox.add(others, { kind: 'typing', threadId: id, personId: reader.personId });
  return { ok: { told: others.length } };
}
