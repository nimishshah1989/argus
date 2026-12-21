import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Pool, PoolClient } from 'pg';
import type { ZodType } from 'zod';
import {
  announceSchema,
  memberAddSchema,
  messageEditSchema,
  messageSendSchema,
  muteSchema,
  readMarkSchema,
  roomCreateSchema,
} from '@uptimo/shared';
import { has, type Role } from '@uptimo/domain';
import {
  actingRefusal,
  contract,
  fieldProblem,
  idOrNotFound,
  NO_BODY,
  refuse,
  withTenant,
  type AuthContext,
} from '../../kernel/index.js';
import { requireAuth } from '../identity/index.js';
import { onlinePeople, Outbox } from './live.js';
import * as members from './members.js';
import * as chat from './service.js';
import { typing } from './signals.js';
import { openWork } from './open-work.js';
import type { Outcome, Reader } from './service.js';

const P = '/api/v1/conversation';

type Params = { id?: string; messageId?: string; personId?: string; workId?: string };
/** The work of one route: the plant's transaction, the reader, the path's ids and the parsed body. */
type Work<B> = (tx: PoolClient, reader: Reader, at: Params, body: B) => Promise<Outcome<unknown>>;

/** Why this login may not chat, or null: it needs `conversation.use`, a named person, and no support grant. */
export function refusalOf(ctx: AuthContext) {
  const acting = actingRefusal(ctx, undefined, 'person');
  if (acting) return acting;
  const held = { role: ctx.role as Role, grants: ctx.grants };
  return ctx.supportGrantId || !ctx.personId || !has(held, 'conversation.use')
    ? refuse(403, 'forbidden', 'You do not have permission for this action')
    : null;
}

export const readerOf = (ctx: AuthContext): Reader => ({
  tenantId: ctx.tenantId,
  loginId: ctx.loginId,
  personId: ctx.personId as string,
  isAdmin: ctx.role === 'admin',
  canManage: has({ role: ctx.role as Role, grants: ctx.grants }, 'conversation.manage'),
  outbox: new Outbox(ctx.tenantId),
});

/**
 * A route handler: signs the caller in, checks the ids in the path are uuids (else 404 before the database sees
 * them), parses the body when the route takes one, and sends what the work decided.
 */
function handler<B>(pool: Pool, work: Work<B>, schema?: ZodType<B>) {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    const ctx = await requireAuth(pool, request, reply);
    if (!ctx) return;
    const refusal = refusalOf(ctx);
    if (refusal) return reply.code(refusal.status).send(refusal.body);
    const at = request.params as Params;
    if (
      ![at.id, at.messageId, at.personId, at.workId].every(
        (v) => v === undefined || idOrNotFound(reply, v, 'id'),
      )
    )
      return;
    const parsed = schema?.safeParse(request.body);
    if (parsed && !parsed.success) {
      const problem = fieldProblem(parsed.error);
      return reply.code(problem.status).send(problem.body);
    }
    const reader = readerOf(ctx);
    const outcome = await withTenant(pool, ctx.tenantId, (tx) =>
      work(tx, reader, at, parsed?.data as B),
    );
    if ('refusal' in outcome) return reply.code(outcome.refusal.status).send(outcome.refusal.body);
    reader.outbox.flush();
    return reply.send(outcome.ok);
  };
}

const ok = async <T>(value: Promise<T>): Promise<Outcome<T>> => ({ ok: await value });
const ids = (at: Params) => ({ thread: at.id as string, message: at.messageId as string });

/** Rooms and direct chats (ADR 0125): the conversation routes under `/api/v1/conversation`. */
export function registerConversationRoutes(app: FastifyInstance, pool: Pool): void {
  app.get(
    `${P}/threads`,
    handler(pool, (tx, r) => ok(chat.listChats(tx, r))),
  );
  app.get(
    `${P}/people`,
    handler(pool, (tx, r) => ok(chat.chatPeople(tx, r))),
  );
  for (const kind of ['ticket', 'machine'] as const)
    app.put(
      `${P}/work/${kind}/:workId`,
      NO_BODY,
      handler(pool, (tx, r, at) => openWork(tx, r, { kind, workId: at.workId as string })),
    );
  app.put(
    `${P}/threads/:id/typing`,
    NO_BODY,
    handler(pool, (tx, r, at) => typing(tx, r, at.id as string)),
  );
  app.get(
    `${P}/online`,
    handler(pool, (_tx, r) => ok(Promise.resolve({ people: onlinePeople(r.tenantId) }))),
  );
  app.post(
    `${P}/rooms`,
    contract({ body: roomCreateSchema }),
    handler(pool, (tx, r, _at, b) => chat.createRoom(tx, r, b), roomCreateSchema),
  );
  app.put(
    `${P}/direct/:personId`,
    NO_BODY,
    handler(pool, (tx, r, at) => chat.openDirect(tx, r, at.personId as string)),
  );

  registerThreadRoutes(app, pool);
  registerMemberRoutes(app, pool);
}

/** One chat's messages, what its reader has seen, and whether it rings. */
function registerThreadRoutes(app: FastifyInstance, pool: Pool): void {
  const T = `${P}/threads/:id`;
  app.get(
    `${T}/messages`,
    handler(pool, (tx, r, at) => chat.readMessages(tx, r, at.id as string)),
  );
  app.post(
    `${T}/messages`,
    contract({ body: messageSendSchema }),
    handler(pool, (tx, r, at, b) => chat.sendMessage(tx, r, at.id as string, b), messageSendSchema),
  );
  app.put(
    `${T}/messages/:messageId`,
    contract({ body: messageEditSchema }),
    handler(pool, (tx, r, at, b) => chat.editMessage(tx, r, ids(at), b.body), messageEditSchema),
  );
  app.delete(
    `${T}/messages/:messageId`,
    handler(pool, (tx, r, at) => chat.withdrawMessage(tx, r, ids(at))),
  );
  app.put(
    `${T}/read`,
    contract({ body: readMarkSchema }),
    handler(pool, (tx, r, at, b) => chat.readUpTo(tx, r, at.id as string, b.seq), readMarkSchema),
  );
  app.put(
    `${T}/mute`,
    contract({ body: muteSchema }),
    handler(pool, (tx, r, at, b) => chat.mute(tx, r, at.id as string, b.muted), muteSchema),
  );
}

/** Who is in a room: for its members to see, and for an admin of the plant or the room to change. */
function registerMemberRoutes(app: FastifyInstance, pool: Pool): void {
  const T = `${P}/threads/:id`;
  app.get(
    `${T}/members`,
    handler(pool, (tx, r, at) => members.listMembers(tx, r, at.id as string)),
  );
  app.post(
    `${T}/members`,
    contract({ body: memberAddSchema }),
    handler(
      pool,
      (tx, r, at, b) =>
        members.changeMember(tx, r, { thread: at.id as string, person: b.personId, add: true }),
      memberAddSchema,
    ),
  );
  app.put(
    `${T}/announce`,
    contract({ body: announceSchema }),
    handler(
      pool,
      (tx, r, at, b) =>
        members.setAnnounce(tx, r, { thread: at.id as string, announce: b.announce }),
      announceSchema,
    ),
  );
  app.delete(
    `${T}/members/:personId`,
    handler(pool, (tx, r, at) =>
      members.changeMember(tx, r, {
        thread: at.id as string,
        person: at.personId as string,
        add: false,
      }),
    ),
  );
}
