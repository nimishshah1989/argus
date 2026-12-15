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
