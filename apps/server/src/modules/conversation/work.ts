import type { PoolClient } from 'pg';
import { machinesByIds } from '../plant/index.js';
import { refsByIds } from '../tickets/index.js';
import * as repo from './repo.js';
import type { Reader } from './service.js';
import { listPeople } from '../identity/index.js';

/** A ticket chat is titled with the ticket's reference, a machine chat with the machine's code. */
export async function workTitles(
  tx: PoolClient,
  tenantId: string,
  targets: readonly { kind: repo.ThreadKind; workId: string | null }[],
): Promise<Map<string, string>> {
  const ids = (kind: repo.WorkKind) =>
    targets.filter((t) => t.kind === kind && t.workId).map((t) => t.workId as string);
  const tickets = ids('ticket');
  const machines = ids('machine');
  const titles = new Map<string, string>();
  if (tickets.length > 0)
    for (const [id, ref] of await refsByIds(tx, tenantId, tickets)) titles.set(id, ref);
  if (machines.length > 0)
    for (const row of await machinesByIds(tx, tenantId, machines)) titles.set(row.id, row.code);
  return titles;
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
