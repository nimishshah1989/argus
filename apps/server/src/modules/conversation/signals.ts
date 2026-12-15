import type { PoolClient } from 'pg';
import * as repo from './repo.js';
import { mayPost, notFound, notPoster, open, tell, type Outcome, type Reader } from './service.js';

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
