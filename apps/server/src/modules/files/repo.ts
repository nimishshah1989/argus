import type { PoolClient } from 'pg';
import { sha256 } from './store.js';

export interface NewFile {
  tenantId: string;
  ticketId?: string | null;
  key: string;
  mime: string;
  bytes: Buffer;
  /** Defaults to a rendered PDF; a logo upload says `logo` and who sent it. */
  kind?: 'pdf' | 'logo' | 'voice' | 'manual';
  uploadedBy?: string | null;
  /** A logo's bytes (at most 256 KB) or a voice note's (at most 512 KB) are kept in the row itself; the database enforces both. */
  content?: Buffer;
}

/** Insert the `file` row for a rendered PDF and return its id. */
export async function insertFileRow(client: PoolClient, file: NewFile): Promise<string> {
  const result = await client.query(
    `INSERT INTO file (tenant_id, kind, s3_key, mime, bytes, sha256, ticket_id, uploaded_by, content)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
    [
      file.tenantId,
      file.kind ?? 'pdf',
      file.key,
      file.mime,
      file.bytes.length,
      sha256(file.bytes),
      file.ticketId ?? null,
      file.uploadedBy ?? null,
      file.content ?? null,
    ],
  );
  return result.rows[0].id as string;
}

/** A machine manual's PDF (ADR 0165), or null when the id is not a manual of this plant. */
export async function manualContent(
  client: Pick<PoolClient, 'query'>,
  tenantId: string,
  id: string,
): Promise<Buffer | null> {
  const row = (
    await client.query(
      "SELECT content FROM file WHERE tenant_id = $1 AND id = $2 AND kind = 'manual'",
      [tenantId, id],
    )
  ).rows[0];
  return (row?.content as Buffer | null | undefined) ?? null;
}

export interface StoredFile {
  id: string;
  kind: string;
  mime: string;
  sha256: string;
  /** Null for a file whose bytes are not kept in the database. */
  content: Buffer | null;
}

/** One file row of the signed-in plant; another plant's id finds nothing (row security). */
export async function selectFile(
  client: Pick<PoolClient, 'query'>,
  id: string,
): Promise<StoredFile | undefined> {
  const row = (
    await client.query('SELECT id, kind, mime, sha256, content FROM file WHERE id = $1', [id])
  ).rows[0];
  return (
    row && { id: row.id, kind: row.kind, mime: row.mime, sha256: row.sha256, content: row.content }
  );
}

/** Nightly: empties voice recordings older than the cutoff (ADR 0105). The row stays; it holds no voice. */
export async function purgeVoiceContent(
  client: Pick<PoolClient, 'query'>,
  tenantId: string,
  cutoff: Date,
): Promise<number> {
  const result = await client.query(
    `UPDATE file SET content = NULL, updated_at = now()
      WHERE tenant_id = $1 AND kind = 'voice' AND content IS NOT NULL AND created_at < $2`,
    [tenantId, cutoff],
  );
  return result.rowCount ?? 0;
}

/** A photo or document shared in a conversation: its bytes kept in the row (ADR 0125, migration 0060). */
export interface NewAttachment {
  tenantId: string;
  threadId: string;
  messageId: string;
  kind: 'photo' | 'document';
  mime: string;
  name: string;
  bytes: Buffer;
  uploadedBy: string;
}

export async function insertAttachment(
  client: Pick<PoolClient, 'query'>,
  a: NewAttachment,
): Promise<string> {
  const result = await client.query(
    `INSERT INTO file (tenant_id, kind, s3_key, mime, bytes, sha256, uploaded_by, content, name, message_id)
     VALUES ($1, $2, 'db:thread/' || $3 || '/' || gen_random_uuid(), $4, $5, $6, $7, $8, $9, $10) RETURNING id`,
    [
      a.tenantId,
      a.kind,
      a.threadId,
      a.mime,
      a.bytes.length,
      sha256(a.bytes),
      a.uploadedBy,
      a.bytes,
      a.name,
      a.messageId,
    ],
  );
  return result.rows[0].id as string;
}

export interface AttachmentRow {
  id: string;
  messageId: string;
  kind: 'photo' | 'document';
  mime: string;
  name: string;
  size: number;
}

/** What each message carries, without the bytes. */
export async function attachmentsOf(
  client: Pick<PoolClient, 'query'>,
  messageIds: readonly string[],
): Promise<AttachmentRow[]> {
  if (messageIds.length === 0) return [];
  const result = await client.query(
    `SELECT id, message_id AS "messageId", kind, mime, coalesce(name, 'file') AS name, bytes::int AS size
       FROM file WHERE message_id = ANY($1::uuid[]) AND content IS NOT NULL ORDER BY created_at, id`,
    [messageIds],
  );
  return result.rows as AttachmentRow[];
}

/** One attachment's bytes and the message it belongs to; the conversation module decides who may see it. */
export async function attachmentContent(
  client: Pick<PoolClient, 'query'>,
  fileId: string,
): Promise<(AttachmentRow & { content: Buffer }) | null> {
  const result = await client.query(
    `SELECT id, message_id AS "messageId", kind, mime, coalesce(name, 'file') AS name, bytes::int AS size, content
       FROM file WHERE id = $1 AND message_id IS NOT NULL AND content IS NOT NULL`,
    [fileId],
  );
  return (result.rows[0] as (AttachmentRow & { content: Buffer }) | undefined) ?? null;
}

/** Withdrawing a message takes its attachments' bytes and names with it; the rows stay. */
export async function blankAttachments(
  client: Pick<PoolClient, 'query'>,
  messageId: string,
): Promise<void> {
  await client.query(
    `UPDATE file SET content = NULL, name = NULL, updated_at = now() WHERE message_id = $1`,
    [messageId],
  );
}

/** A photo on a breakdown (Bhaven's review row 83, ADR 0215), without its bytes. */
export interface TicketPhotoRow {
  id: string;
  name: string;
  size: number;
  uploadedBy: string | null;
  createdAt: string;
}

type Query = Pick<PoolClient, 'query'>;
const COLUMNS = `id, coalesce(name, 'photo') AS name, bytes::int AS size, uploaded_by AS "uploadedBy",
  to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "createdAt"`;

/** A breakdown's photos, oldest first. */
export async function ticketPhotos(client: Query, ticketId: string): Promise<TicketPhotoRow[]> {
  const result = await client.query(
    `SELECT ${COLUMNS} FROM file
      WHERE ticket_id = $1 AND kind = 'photo' AND content IS NOT NULL ORDER BY created_at, id`,
    [ticketId],
  );
  return result.rows as TicketPhotoRow[];
}

/**
 * Keeps a photo on a breakdown, its bytes in the row (the database allows a photo up to 10 MB there, migration 0080).
 * The same picture sent twice to one breakdown is kept once: a resend after a dropped connection answers the first.
 */
export async function insertTicketPhoto(
  client: Query,
  photo: {
    tenantId: string;
    ticketId: string;
    mime: string;
    name: string;
    bytes: Buffer;
    uploadedBy: string | null;
  },
): Promise<{ row: TicketPhotoRow; added: boolean }> {
  const hash = sha256(photo.bytes);
  const again = await client.query(
    `SELECT ${COLUMNS} FROM file
      WHERE ticket_id = $1 AND kind = 'photo' AND sha256 = $2 AND content IS NOT NULL LIMIT 1`,
    [photo.ticketId, hash],
  );
  if (again.rows[0]) return { row: again.rows[0] as TicketPhotoRow, added: false };
  const result = await client.query(
    `INSERT INTO file (tenant_id, kind, s3_key, mime, bytes, sha256, ticket_id, uploaded_by, content, name)
     VALUES ($1, 'photo', 'db:ticket/' || $2::text || '/' || gen_random_uuid(), $3, $4, $5, $2::uuid, $6, $7, $8)
     RETURNING ${COLUMNS}`,
    [
      photo.tenantId,
      photo.ticketId,
      photo.mime,
      photo.bytes.length,
      hash,
      photo.uploadedBy,
      photo.bytes,
      photo.name,
    ],
  );
  return { row: result.rows[0] as TicketPhotoRow, added: true };
}

/** One photo of one breakdown, with its bytes; null when the id is not a photo of that breakdown. */
export async function ticketPhotoContent(
  client: Query,
  ticketId: string,
  photoId: string,
): Promise<{ mime: string; name: string; content: Buffer; sha256: string } | null> {
  const result = await client.query(
    `SELECT mime, coalesce(name, 'photo') AS name, content, sha256 FROM file
      WHERE id = $1 AND ticket_id = $2 AND kind = 'photo' AND content IS NOT NULL`,
    [photoId, ticketId],
  );
  return (
    (result.rows[0] as { mime: string; name: string; content: Buffer; sha256: string }) ?? null
  );
}

/** How many photos a breakdown has. */
export async function ticketPhotoCount(client: Query, ticketId: string): Promise<number> {
  const result = await client.query(
    "SELECT count(*)::int AS n FROM file WHERE ticket_id = $1 AND kind = 'photo' AND content IS NOT NULL",
    [ticketId],
  );
  return result.rows[0].n as number;
}

/** A document or photo on a machine (Bhaven's review row 84, ADR 0222), without its bytes. */
export interface MachineFileRow {
  id: string;
  name: string;
  type: string;
  size: number;
  /** The uploader's person id; the route turns it into a name. */
  uploadedBy: string | null;
  createdAt: string;
}

type MachineQuery = Pick<PoolClient, 'query'>;
const MACHINE_COLUMNS = `id, coalesce(name, 'file') AS name, mime AS type, bytes::int AS size, uploaded_by AS "uploadedBy",
  to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "createdAt"`;
const KEPT = `machine_id = $1 AND kind IN ('document', 'photo') AND removed_at IS NULL AND content IS NOT NULL`;

/** A machine's documents, newest first; a removed one is left out. */
export async function machineFiles(
  client: MachineQuery,
  machineId: string,
): Promise<MachineFileRow[]> {
  const result = await client.query(
    `SELECT ${MACHINE_COLUMNS} FROM file WHERE ${KEPT} ORDER BY created_at DESC, id`,
    [machineId],
  );
  return result.rows as MachineFileRow[];
}

/** How many documents a machine keeps. */
export async function machineFileCount(client: MachineQuery, machineId: string): Promise<number> {
  const result = await client.query(`SELECT count(*)::int AS n FROM file WHERE ${KEPT}`, [
    machineId,
  ]);
  return result.rows[0].n as number;
}

/**
 * Keeps a document on a machine, its bytes in the row. The same file sent twice to one machine is kept once: a resend
 * after a dropped connection answers the first.
 */
export async function insertMachineFile(
  client: MachineQuery,
  file: {
    tenantId: string;
    machineId: string;
    kind: 'document' | 'photo';
    mime: string;
    name: string;
    bytes: Buffer;
    uploadedBy: string | null;
  },
): Promise<{ row: MachineFileRow; added: boolean }> {
  const hash = sha256(file.bytes);
  const again = await client.query(
    `SELECT ${MACHINE_COLUMNS} FROM file WHERE ${KEPT} AND sha256 = $2 LIMIT 1`,
    [file.machineId, hash],
  );
  if (again.rows[0]) return { row: again.rows[0] as MachineFileRow, added: false };
  const result = await client.query(
    `INSERT INTO file (tenant_id, kind, s3_key, mime, bytes, sha256, machine_id, uploaded_by, content, name)
     VALUES ($1, $2, 'db:machine/' || $3::text || '/' || gen_random_uuid(), $4, $5, $6, $3::uuid, $7, $8, $9)
     RETURNING ${MACHINE_COLUMNS}`,
    [
      file.tenantId,
      file.kind,
      file.machineId,
      file.mime,
      file.bytes.length,
      hash,
      file.uploadedBy,
      file.bytes,
      file.name,
    ],
  );
  return { row: result.rows[0] as MachineFileRow, added: true };
}

/** One document of one machine, with its bytes; null when the id is not a kept document of that machine. */
export async function machineFileContent(
  client: MachineQuery,
  machineId: string,
  fileId: string,
): Promise<{ mime: string; name: string; content: Buffer; sha256: string } | null> {
  const result = await client.query(
    `SELECT mime, coalesce(name, 'file') AS name, content, sha256 FROM file WHERE ${KEPT} AND id = $2`,
    [machineId, fileId],
  );
  return (
    (result.rows[0] as { mime: string; name: string; content: Buffer; sha256: string }) ?? null
  );
}

/**
 * A photo kept on a machine, by its id alone (ADR 0380: a details plate waiting to be read). Only a photo: a document
 * is never read this way.
 */
export async function machinePhoto(
  client: MachineQuery,
  fileId: string,
): Promise<{ machineId: string; mime: string; content: Buffer; createdAt: Date } | null> {
  const result = await client.query(
    `SELECT machine_id AS "machineId", mime, content, created_at AS "createdAt" FROM file
     WHERE id = $1 AND kind = 'photo' AND machine_id IS NOT NULL AND removed_at IS NULL AND content IS NOT NULL`,
    [fileId],
  );
  return (
    (result.rows[0] as { machineId: string; mime: string; content: Buffer; createdAt: Date }) ??
    null
  );
}

/** Takes a document off its machine's page: the row and its bytes stay (0009), marked with when (ADR 0222). */
export async function removeMachineFile(
  client: MachineQuery,
  machineId: string,
  fileId: string,
): Promise<MachineFileRow | null> {
  const result = await client.query(
    `UPDATE file SET removed_at = now(), updated_at = now() WHERE ${KEPT} AND id = $2 RETURNING ${MACHINE_COLUMNS}`,
    [machineId, fileId],
  );
  return (result.rows[0] as MachineFileRow) ?? null;
}
