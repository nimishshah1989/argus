import type { PoolClient } from 'pg';
import type { PgBoss } from 'pg-boss';
import { notify } from '../notifications/index.js';
import { onlinePeople } from './live.js';
import * as repo from './repo.js';
import type { Reader } from './service.js';

/** One phone push per chat per person in this window, however many messages arrive in it (ADR 0155). */
export const PUSH_WINDOW_MS = 60_000;

/** The job queue is set after the routes are registered, so it is asked for at send time. */
let bossOf: () => PgBoss | null = () => null;
export function setChatBoss(get: () => PgBoss | null): void {
  bossOf = get;
}

/**
 * Phone push for a new message (ADR 0155): to the chat's other members who have no Chat screen open (an open screen
 * hears the live stream) and have not muted it, unless the message mentions them. The push says only "New chat
 * message": no text, no sender, no chat name, because a lock screen is seen by anyone nearby. Sent through the
 * notifications module in the same transaction, so a message that is not saved tells nobody.
 */
export async function pushNewMessage(
  tx: PoolClient,
  reader: Reader,
  threadId: string,
  { mentions = [], now = new Date() }: { mentions?: readonly string[]; now?: Date } = {},
): Promise<number> {
  const online = new Set(onlinePeople(reader.tenantId));
  const to = (await repo.selectMuted(tx, threadId))
    .filter((m) => m.personId !== reader.personId && !online.has(m.personId))
    .filter((m) => !m.muted || mentions.includes(m.personId))
    .map((m) => m.personId);
  if (to.length === 0) return 0;
  const window = Math.floor(now.getTime() / PUSH_WINDOW_MS);
  const told = await notify(tx, bossOf(), {
    tenantId: reader.tenantId,
    to,
    kind: 'chat.message',
    dedupeKey: `chat:${threadId}:${window}`,
    now,
  });
  return told.filter((t) => t.created).length;
}
