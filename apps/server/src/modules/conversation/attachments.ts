import type { PoolClient } from 'pg';
import type { Message } from '@uptimo/shared';
import {
  attachmentContent,
  cleanName,
  insertAttachment,
  sniff,
  type AttachmentRow,
} from '../files/index.js';
import { pushNewMessage } from './push.js';
import * as repo from './repo.js';
import {
  invalid,
  mayPost,
  notFound,
  notPoster,
  oneMessage,
  open,
  tell,
  type Outcome,
  type Reader,
} from './service.js';

/** One upload: the bytes, the sender's file name and the key that makes a resend harmless. */
export interface Upload {
  bytes: Buffer | null;
  name: string | undefined;
  clientKey: string | undefined;
}

const KEY = /^[A-Za-z0-9_-]{1,80}$/;

/**
 * `POST /conversation/threads/:id/files`: a photo or document becomes a message of its own, with no text. What it
 * is comes from its first bytes (ADR 0125): JPEG, PNG or WebP up to 5 MB; PDF or office files up to 10 MB.
 */
export async function attach(
  tx: PoolClient,
  reader: Reader,
  id: string,
  upload: Upload,
): Promise<Outcome<Message>> {
  const found = await open(tx, reader, id, true);
  if (!found) return notFound();
  if (!mayPost(found, reader)) return notPoster();
  if (!upload.clientKey || !KEY.test(upload.clientKey))
    return invalid('A client key is required', 'clientKey');
  const again = await repo.selectByKey(tx, id, upload.clientKey);
  if (again) return { ok: await oneMessage(tx, reader, id, again.id) };
  const kind = sniff(upload.bytes ?? Buffer.alloc(0));
  if (!kind.ok) return invalid(kind.problem, 'file');
  const messageId = await repo.insertMessage(tx, {
    tenantId: reader.tenantId,
    threadId: id,
    authorId: reader.personId,
    loginId: reader.loginId,
    body: null,
    mentions: [],
    key: upload.clientKey,
  });
  await insertAttachment(tx, {
    tenantId: reader.tenantId,
    threadId: id,
    messageId,
    kind: kind.kind,
    mime: kind.mime,
    name: cleanName(upload.name, kind.ext),
    bytes: upload.bytes as Buffer,
    uploadedBy: reader.personId,
  });
  const seq = (await repo.selectMessage(tx, id, messageId))?.seq ?? 0;
  await repo.markRead(tx, id, reader.personId, seq);
  await tell(tx, reader, id, 'message');
  await pushNewMessage(tx, reader, id);
  return { ok: await oneMessage(tx, reader, id, messageId) };
}

/**
 * `GET /conversation/threads/:id/files/:fileId`: the bytes, for a member who can see the message it came with (not
 * one sent before they joined, not a withdrawn one). Anything else is a 404.
 */
export async function download(
  tx: PoolClient,
  reader: Reader,
  ids: { thread: string; file: string },
): Promise<Outcome<AttachmentRow & { content: Buffer }>> {
  const found = await open(tx, reader, ids.thread);
  const file = found ? await attachmentContent(tx, ids.file) : null;
  const message = file ? await repo.selectMessage(tx, ids.thread, file.messageId) : null;
  if (!found || !file || !message || message.deletedAt) return notFound();
  if (message.createdAt < found.standing.joinedAt) return notFound();
  return { ok: file };
}
