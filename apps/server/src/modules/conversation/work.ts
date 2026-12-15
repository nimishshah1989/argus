import type { PoolClient } from 'pg';
import { machinesByIds } from '../plant/index.js';
import { ticketChatHeads, type TicketChatHead } from '../tickets/index.js';
import * as repo from './repo.js';
import type { Reader } from './service.js';
import { listPeople } from '../identity/index.js';

/** What a work chat shows of what it is about: its title, and for a ticket the ticket's state (ADR 0160). */
export interface WorkHead {
  title: string;
  ticket: {
    kind: TicketChatHead['kind'];
    status: TicketChatHead['status'];
    running: boolean;
  } | null;
}

/** A ticket chat is titled with the ticket's reference, a machine chat with the machine's code. */
export async function workHeads(
  tx: PoolClient,
  tenantId: string,
  targets: readonly { kind: repo.ThreadKind; workId: string | null }[],
): Promise<Map<string, WorkHead>> {
  const ids = (kind: repo.WorkKind) =>
    targets.filter((t) => t.kind === kind && t.workId).map((t) => t.workId as string);
  const machines = ids('machine');
  const heads = new Map<string, WorkHead>();
  for (const [id, { ref, ...ticket }] of await ticketChatHeads(tx, tenantId, ids('ticket')))
    heads.set(id, { title: ref, ticket });
  if (machines.length > 0)
    for (const row of await machinesByIds(tx, tenantId, machines))
      heads.set(row.id, { title: row.code, ticket: null });
  return heads;
}

/**
 * A room or direct chat mentions only its members. A ticket or machine chat may mention anyone active at the plant,
 * who then joins it, so the mention reaches them (ADR 0156).
 */
export async function mayMention(
  tx: PoolClient,
  reader: Reader,
  thread: repo.ThreadRow,
  mentions: string[],
): Promise<boolean> {
  const members = new Set((await repo.selectMembers(tx, thread.id)).map((m) => m.personId));
  const outsiders = mentions.filter((m) => !members.has(m));
  if (outsiders.length === 0) return true;
  if (!thread.workId) return false;
  const people = (await listPeople(tx)) as { id: string; active: boolean }[];
  const active = new Set(people.filter((p) => p.active).map((p) => p.id));
  if (!outsiders.every((p) => active.has(p))) return false;
  for (const personId of outsiders)
    await repo.insertMember(tx, {
      tenantId: reader.tenantId,
      threadId: thread.id,
      personId,
      role: 'member',
    });
  return true;
}
