import type { PoolClient } from 'pg';
import type { ThreadSummary } from '@uptimo/shared';
import * as repo from './repo.js';
import { notFound, summaryOf, type Outcome, type Reader } from './service.js';
import { syncTicketLines } from './ticket-lines.js';
import { workHeads } from './work.js';

/**
 * Ticket and machine chats (ADR 0156): one per ticket or machine, made the first time anyone opens it. Anyone who
 * may chat may open one, as anyone at the plant may open the ticket or machine page; opening it makes them a member,
 * so its unread count, ticks and phone push reach them from then on. They see it from its first message.
 */
export async function openWork(
  tx: PoolClient,
  reader: Reader,
  target: { kind: repo.WorkKind; workId: string },
): Promise<Outcome<ThreadSummary>> {
  const titled = await workHeads(tx, reader.tenantId, [target]);
  if (!titled.has(target.workId)) return notFound();
  const thread = await repo.ensureWorkThread(tx, {
    tenantId: reader.tenantId,
    ...target,
    by: reader.personId,
  });
  if (target.kind === 'ticket')
    await syncTicketLines(tx, {
      tenantId: reader.tenantId,
      threadId: thread.id,
      ticketId: target.workId,
    });
  await repo.insertMember(tx, {
    tenantId: reader.tenantId,
    threadId: thread.id,
    personId: reader.personId,
    role: 'member',
  });
  return { ok: await summaryOf(tx, reader, thread.id) };
}
