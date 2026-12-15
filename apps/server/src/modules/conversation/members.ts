import type { PoolClient } from 'pg';
import type { MembersReply, ThreadSummary } from '@uptimo/shared';
import { peopleByIds } from '../identity/index.js';
import * as repo from './repo.js';
import { mayManageMembers, type Standing } from './rules.js';
import {
  activeIds,
  forbidden,
  invalid,
  notFound,
  open,
  record,
  summaryOf,
  tell,
  type Outcome,
  type Reader,
} from './service.js';

async function membersOf(tx: PoolClient, reader: Reader, id: string): Promise<MembersReply> {
  const rows = await repo.selectMembers(tx, id);
  const names = new Map(
    (
      await peopleByIds(
        tx,
        reader.tenantId,
        rows.map((r) => r.personId),
      )
    ).map((p) => [p.id, p.name]),
  );
  return {
    members: rows.map((r) => ({
      personId: r.personId,
      name: names.get(r.personId) ?? 'Former staff',
      role: r.role,
    })),
  };
}

/** Changing a room's members is for an admin or the room's own admins. */
async function managed(
  tx: PoolClient,
  reader: Reader,
  id: string,
): Promise<{ standing: Standing; can: boolean } | null> {
  const found = await open(tx, reader, id);
  if (!found || found.thread.kind !== 'room') return null;
  return { standing: found.standing, can: mayManageMembers(found.standing, reader.canManage) };
}

export async function listMembers(
  tx: PoolClient,
  reader: Reader,
  id: string,
): Promise<Outcome<MembersReply>> {
  // Any chat's members are for its own members to see: a direct chat needs them for "Online" and "typing"
  // (ADR 0129), a ticket or machine chat to show who is in it (ADR 0156). Changing them is for rooms only.
  return (await open(tx, reader, id)) ? { ok: await membersOf(tx, reader, id) } : notFound();
}

export async function changeMember(
  tx: PoolClient,
  reader: Reader,
  input: { thread: string; person: string; add: boolean },
): Promise<Outcome<MembersReply>> {
  const room = await managed(tx, reader, input.thread);
  if (!room) return notFound();
  if (!room.can) return forbidden('Only an admin of this room changes who is in it');
  if (input.add) {
    if (!(await activeIds(tx, [input.person])).has(input.person))
      return invalid('That person is not at this plant', 'personId');
    await repo.insertMember(tx, {
      tenantId: reader.tenantId,
      threadId: input.thread,
      personId: input.person,
      role: 'member',
    });
  } else {
    if (input.person === reader.personId)
      return invalid('Leave by asking another admin', 'personId');
    await repo.deleteMember(tx, input.thread, input.person);
  }
  await record(tx, reader, {
    action: input.add ? 'conversation.member_add' : 'conversation.member_remove',
    threadId: input.thread,
    after: { personId: input.person },
  });
  await tell(tx, reader, input.thread, 'thread');
  reader.outbox.add([input.person], { kind: 'thread', threadId: input.thread });
  return { ok: await membersOf(tx, reader, input.thread) };
}

/** `PUT .../announce`: a room's manager makes it announcements-only, or ordinary again (ADR 0127); audited. */
export async function setAnnounce(
  tx: PoolClient,
  reader: Reader,
  input: { thread: string; announce: boolean },
): Promise<Outcome<ThreadSummary>> {
  const room = await managed(tx, reader, input.thread);
  if (!room) return notFound();
  if (!room.can) return forbidden('Only an admin of this room changes who posts in it');
  await repo.setAnnounce(tx, input.thread, input.announce);
  await record(tx, reader, {
    action: 'conversation.announce',
    threadId: input.thread,
    after: { announce: input.announce },
  });
  await tell(tx, reader, input.thread, 'thread');
  return { ok: await summaryOf(tx, reader, input.thread) };
}
