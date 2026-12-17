import type { PoolClient } from 'pg';
import type { TicketListener } from '../../kernel/index.js';
import { notify } from '../notifications/index.js';
import { loadEvents } from '../tickets/index.js';
import { publish } from './live.js';
import * as repo from './repo.js';

/**
 * A ticket listener runs inside the ticket's transaction and is told nothing when it commits, so the live event waits
 * this long; a reader who asks before the commit sees the line on the next event or the open chat's 30-second read.
 */
const AFTER_COMMIT_MS = 1_500;

/** Ticket events a chat does not tell: a field edit, and the retired tags (the ticket page shows them). */
const QUIET = new Set(['edit', 'tag_add', 'tag_remove']);
/** The longest note an event line carries, so a long update stays a line. */
const NOTE_MAX = 280;

/**
 * Ticket events as lines in the ticket's chat (ADR 0160): raised, started, waiting, back, closed and the rest, each
 * at its own time by the person who did it, in order with the talk. Lines are written once per event
 * (`ticket-event:<seq>`). Nothing is written for a ticket nobody has opened a chat on; the first opening writes the
 * ticket's events so far.
 */
export async function syncTicketLines(
  tx: PoolClient,
  input: { tenantId: string; threadId: string; ticketId: string },
): Promise<number> {
  const done = await repo.lastEventSeq(tx, input.threadId);
  const fresh = (await loadEvents(tx, input.ticketId)).filter(
    (e) => e.seq > done && !QUIET.has(e.type),
  );
  for (const e of fresh)
    await repo.insertEventLine(tx, {
      tenantId: input.tenantId,
      threadId: input.threadId,
      at: e.at,
      by: e.actingPersonId,
      event: e.type,
      eventSeq: e.seq,
      text: e.text ? e.text.slice(0, NOTE_MAX) : null,
      personId: (e.payload.toPersonId as string | undefined) ?? null,
    });
  return fresh.length;
}

/**
 * The tickets module's write listener: a ticket that has a chat gets its new events as lines. An assign (ADR 0162)
 * also tells the person named, by push, and puts them in the ticket's chat, chat or not.
 */
export const ticketLinesListener: TicketListener = async (client, write) => {
  const threadId = await repo.ticketThreadId(client, write.tenantId, write.ticketId);
  if (write.command === 'assign') await tellAssigned(client, write, threadId);
  if (!threadId) return;
  const added = await syncTicketLines(client, {
    tenantId: write.tenantId,
    threadId,
    ticketId: write.ticketId,
  });
  if (added === 0) return;
  const people = (await repo.selectMembers(client, threadId)).map((m) => m.personId);
  setTimeout(
    () => publish(write.tenantId, people, { kind: 'message', threadId }),
    AFTER_COMMIT_MS,
  ).unref();
};

async function tellAssigned(
  client: PoolClient,
  write: Parameters<TicketListener>[1],
  threadId: string | null,
): Promise<void> {
  const last = (await loadEvents(client, write.ticketId)).filter((e) => e.type === 'assign').at(-1);
  const personId = last?.payload.toPersonId as string | undefined;
  if (!last || !personId) return;
  if (threadId)
    await repo.insertMember(client, {
      tenantId: write.tenantId,
      threadId,
      personId,
      role: 'member',
    });
  await notify(client, write.boss ?? null, {
    tenantId: write.tenantId,
    to: [personId],
    kind: 'ticket.assigned',
    ticketId: write.ticketId,
    dedupeKey: `assign:${write.ticketId}:${last.seq}`,
    now: write.now,
  });
}
