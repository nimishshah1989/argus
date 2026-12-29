import type { FastifyInstance } from 'fastify';
import type { Pool, PoolClient } from 'pg';
import { myActionBodySchema, type MyAction, type MyActionBody } from '@uptimo/shared';
import { has, type NudgeAck } from '@uptimo/domain';
import { contract, fieldProblem, refuse, withTenant, type Refusal } from '../../kernel/index.js';
import { nameCodes, personCode, personNames, requireAuth } from '../identity/index.js';
import { audit } from '../ops/index.js';
import { actorOf, forbidden, plantToday, saveNudgeAck, selectNudgeAck } from '../plant/index.js';
import { registerDeskActionRoutes } from './desk-actions.js';
import { readNudgeAcks, type NudgeBoardOf } from './nudges.js';

/**
 * The assignment loop (ADR 0111): an Action Center item acknowledged with an owner is that person's to do. These two
 * routes are the owner's side of it: their open items, and the answer (done, or not done with a note). Done resolves
 * the item on the Action Center itself, because it is the same stored record (`setting` row `nudge:<key>`), not a
 * copy of it.
 *
 * The owner is matched by name, trimmed and without regard to case, exactly as the Action Center draws its owner
 * chip (`action-center/adapter.ts`): the stored record has always held the owner as the name the plant lists.
 * Anyone signed in as a person may ask; a login with no person behind it (a shared phone with nobody chosen, the
 * board) has no items.
 */
type Ctx = {
  tenantId: string;
  loginId: string;
  personId: string | null;
  supportGrantId?: string | null;
};

const NUDGE_PREFIX = 'nudge:';
const same = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();

/** The signed-in person's name as the plant lists it; null when the login has no person. */
async function myName(tx: PoolClient, ctx: Ctx): Promise<string | null> {
  if (ctx.personId === null) return null;
  return (await personNames(tx, ctx.tenantId)).get(personCode(ctx.personId)) ?? null;
}

const isMine = (ack: NudgeAck | undefined, name: string): ack is NudgeAck =>
  ack !== undefined && ack.status === 'ack' && ack.owner.trim() !== '' && same(ack.owner, name);

/** The person's open items: acknowledged, owned by them, and still on today's board. Earliest due first, undated last. */
async function listMine(tx: PoolClient, ctx: Ctx, boardOf: NudgeBoardOf): Promise<MyAction[]> {
  const name = await myName(tx, ctx);
  if (name === null) return [];
  const acks = await readNudgeAcks(tx);
  const keys = Object.keys(acks).filter((key) => isMine(acks[key], name));
  if (keys.length === 0) return [];
  const { board } = await boardOf(tx, ctx.tenantId, await plantToday(tx, ctx.tenantId));
  const names = await personNames(tx, ctx.tenantId);
  const mine: MyAction[] = [];
  for (const key of keys) {
    const nudge = board.nudges.find((candidate) => candidate.key === key);
    if (!nudge) continue;
    const ack = acks[key]!;
    mine.push({
      key,
      title: nameCodes(nudge.title, names),
      due: ack.due,
      note: ack.note,
      assignedAt: ack.at,
    });
  }
  return mine.sort(
    (a, b) =>
      (a.due || '9999').localeCompare(b.due || '9999') || a.assignedAt.localeCompare(b.assignedAt),
  );
}

/**
 * The owner's answer. Done resolves the item (the record's status becomes `done`, what the Action Center shows as
 * Resolved); not done keeps it acknowledged and theirs. Either way the note is saved, the owner and the due date are
 * left as the supervisor set them, and one audit line names the row and the change.
 */
async function answerMine(
  tx: PoolClient,
  ctx: Ctx,
  answer: { key: string; body: MyActionBody },
  boardOf: NudgeBoardOf,
): Promise<Refusal | { status: 200; body: { actions: MyAction[] } }> {
  const { key, body } = answer;
  const name = await myName(tx, ctx);
  const rowKey = `${NUDGE_PREFIX}${key}`;
  // One answer at a time per item: a late "not done" must not undo a "done" that has just been saved.
  await tx.query('SELECT pg_advisory_xact_lock(hashtext($1))', [
    `nudge-answer:${ctx.tenantId}:${key}`,
  ]);
  const existing = await selectNudgeAck(tx, rowKey);
  const stored = existing?.value as NudgeAck | undefined;
  if (name === null || !isMine(stored, name))
    return refuse(404, 'not_found', 'No such item assigned to you', 'key');
  const at = (await tx.query('SELECT now() AS at')).rows[0].at as Date;
  const ack: NudgeAck = {
    ...stored,
    status: body.done ? 'done' : 'ack',
    note: body.note ?? stored.note,
    at: body.done ? at.toISOString() : stored.at,
  };
  const row = await saveNudgeAck(tx, { tenantId: ctx.tenantId, key: rowKey, value: ack });
  await audit.record(tx, {
    tenantId: ctx.tenantId,
    loginId: ctx.loginId,
    supportGrantId: ctx.supportGrantId,
    action: body.done ? 'nudge.resolve' : 'nudge.owner_note',
    entity: 'setting',
    entityId: row.id,
    before: stored,
    after: ack,
  });
  return { status: 200, body: { actions: await listMine(tx, ctx, boardOf) } };
}

export function registerMyActionRoutes(
  app: FastifyInstance,
  pool: Pool,
  boardOf: NudgeBoardOf,
): void {
  registerDeskActionRoutes(app, pool, boardOf);
  app.get('/api/v1/my/actions', async (request, reply) => {
    const ctx = await requireAuth(pool, request, reply);
    if (!ctx) return;
    if (!has(actorOf(ctx), 'actions.mine')) return forbidden(reply);
    const actions = await withTenant(pool, ctx.tenantId, (tx) => listMine(tx, ctx, boardOf));
    reply.send({ actions });
  });
  app.put(
    '/api/v1/my/actions/:key',
    contract({ body: myActionBodySchema }),
    async (request, reply) => {
      const ctx = await requireAuth(pool, request, reply);
      if (!ctx) return;
      if (!has(actorOf(ctx), 'actions.mine')) return forbidden(reply);
      const parsed = myActionBodySchema.safeParse(request.body);
      if (!parsed.success) {
        const { status, body } = fieldProblem(parsed.error);
        return reply.code(status).send(body);
      }
      const key = (request.params as { key: string }).key;
      const outcome = await withTenant(pool, ctx.tenantId, (tx) =>
        answerMine(tx, ctx, { key, body: parsed.data }, boardOf),
      );
      reply.code(outcome.status).send(outcome.body);
    },
  );
}
