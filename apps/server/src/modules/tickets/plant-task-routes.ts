import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Pool } from 'pg';
import type { z } from 'zod';
import { canWork, has, type Role } from '@uptimo/domain';
import {
  answerChecklistSchema,
  apiError,
  createPlantTaskSchema,
  editSeriesSchema,
  isUuid,
  stopSeriesSchema,
} from '@uptimo/shared';
import { z as zod } from 'zod';
import { contract, fieldProblem, withTenant } from '../../kernel/index.js';
import { requireAuth } from '../identity/index.js';
import { actorOf } from '../plant/index.js';
import * as idem from './repo/idempotency.js';
import { isTaskOwner } from './repo/task-series.js';
import { runOutcome } from './outcome.js';
import { createPlantTask, editSeries, stopSeries, type Who } from './plant-tasks.js';
import { answerChecklist, listPlantTasks, seriesReply } from './plant-task-reads.js';

/**
 * Plant tasks (ADR 0450). Making and changing tasks is for whoever may assign work (`tickets.assign`: supervisors and
 * up); answering a checklist is for maintenance (`tickets.work`), as starting and closing the task is. Reading the
 * list is for both.
 */

type Auth = NonNullable<Awaited<ReturnType<typeof requireAuth>>>;
type Sent = { status: number; body: unknown };
const P = '/api/v1/plant-tasks';
const FORBIDDEN: Sent = {
  status: 403,
  body: apiError('forbidden', 'You do not have permission for this action'),
};
const NOT_FOUND: Sent = { status: 404, body: apiError('not_found', 'Unknown task', 'id') };

const mayPlan = (ctx: Auth): boolean =>
  has({ role: ctx.role as Role, grants: ctx.grants }, 'tickets.assign');
const mayWork = (ctx: Auth): boolean => canWork(actorOf(ctx));
/** Reading the list or ticking a checklist: every login that works on the floor, operators included (ADR 0450). */
const mayRead = (ctx: Auth): boolean =>
  mayPlan(ctx) || mayWork(ctx) || has(actorOf(ctx), 'tickets.raise');
const whoOf = (ctx: Auth): Who => ({
  tenantId: ctx.tenantId,
  loginId: ctx.loginId,
  personId: ctx.personId,
});

const DAY = /^\d{4}-\d{2}-\d{2}$/;
export const listPlantTasksQuerySchema = zod
  .object({ from: zod.string().regex(DAY), to: zod.string().regex(DAY) })
  .strict()
  .refine((q) => q.from <= q.to, { message: 'from must not be after to', path: ['to'] })
  .refine((q) => (Date.parse(q.to) - Date.parse(q.from)) / 86_400_000 <= 92, {
    message: 'A list covers at most three months',
    path: ['to'],
  });

const isSent = (value: unknown): value is Sent =>
  typeof value === 'object' && value !== null && 'status' in value && 'body' in value;

function send(reply: FastifyReply, outcome: unknown, ok = 200): void {
  if (isSent(outcome)) reply.code(outcome.status).send(outcome.body);
  else reply.code(ok).send(outcome);
}

/** Auth, the permission and the body, or the refusal already sent. */
async function gate<T extends z.ZodTypeAny>(
  pool: Pool,
  request: FastifyRequest,
  reply: FastifyReply,
  check: { may: (ctx: Auth) => boolean; schema: T; source?: 'body' | 'query' },
): Promise<{ ctx: Auth; data: z.infer<T> } | null> {
  const ctx = await requireAuth(pool, request, reply);
  if (!ctx) return null;
  if (!check.may(ctx)) {
    send(reply, FORBIDDEN);
    return null;
  }
  const parsed = check.schema.safeParse(check.source === 'query' ? request.query : request.body);
  if (!parsed.success) {
    send(reply, fieldProblem(parsed.error));
    return null;
  }
  return { ctx, data: parsed.data };
}

async function create(pool: Pool, request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const key = idem.idempotencyKey(request.headers);
  if (!key) {
    send(reply, { status: 422, body: apiError('validation', idem.KEY_REQUIRED, 'idempotencyKey') });
    return;
  }
  const g = await gate(pool, request, reply, { may: mayPlan, schema: createPlantTaskSchema });
  if (!g) return;
  const binding = idem.computeBinding(g.ctx.tenantId, g.ctx.loginId, key, [
    'plant-task',
    g.data,
    idem.phoneActor(g.ctx),
  ]);
  const outcome = await runOutcome(pool, binding, async (client) => {
    const stored = await idem.getIdempotent(client, binding);
    if (stored) return stored;
    const made = await createPlantTask(client, whoOf(g.ctx), g.data, { key, now: new Date() });
    const result: Sent = isSent(made) ? made : { status: 201, body: made };
    if (result.status === 201)
      await idem.storeIdempotent(client, { ...binding, command: 'plant-task', result });
    return result;
  });
  send(reply, outcome);
}

async function list(pool: Pool, request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const g = await gate(pool, request, reply, {
    may: mayRead,
    schema: listPlantTasksQuerySchema,
    source: 'query',
  });
  if (!g) return;
  const out = await withTenant(pool, g.ctx.tenantId, (client) =>
    listPlantTasks(client, g.ctx.tenantId, { ...g.data, now: new Date() }),
  );
  send(reply, out);
}

const idOf = (request: FastifyRequest): string | null => {
  const id = (request.params as { id: string }).id;
  return isUuid(id) ? id : null;
};

async function readSeries(pool: Pool, request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await requireAuth(pool, request, reply);
  if (!ctx) return;
  if (!mayRead(ctx)) return send(reply, FORBIDDEN);
  const id = idOf(request);
  if (!id) return send(reply, NOT_FOUND);
  const out = await withTenant(pool, ctx.tenantId, (client) =>
    seriesReply(client, ctx.tenantId, id),
  );
  send(reply, out ?? NOT_FOUND);
}

async function edit(pool: Pool, request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const id = idOf(request);
  const g = await gate(pool, request, reply, { may: mayPlan, schema: editSeriesSchema });
  if (!g) return;
  if (!id) return send(reply, NOT_FOUND);
  const out = await withTenant(pool, g.ctx.tenantId, (client) =>
    editSeries(client, whoOf(g.ctx), id, { body: g.data, now: new Date() }),
  );
  send(reply, out);
}

async function stop(pool: Pool, request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const id = idOf(request);
  const g = await gate(pool, request, reply, { may: mayPlan, schema: stopSeriesSchema });
  if (!g) return;
  if (!id) return send(reply, NOT_FOUND);
  const out = await withTenant(pool, g.ctx.tenantId, (client) =>
    stopSeries(client, g.ctx.tenantId, id, g.data),
  );
  send(reply, out);
}

async function checklist(pool: Pool, request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const id = idOf(request);
  // Maintenance, or the person the task is assigned to, whatever their role (ADR 0450).
  const g = await gate(pool, request, reply, { may: mayRead, schema: answerChecklistSchema });
  if (!g) return;
  if (!id) return send(reply, NOT_FOUND);
  // On a shared floor phone the session's person is the one chosen on the phone (Change person), never the login.
  const person = g.ctx.personId;
  const out = await withTenant(pool, g.ctx.tenantId, async (client) => {
    if (!mayWork(g.ctx) && !(await isTaskOwner(client, g.ctx.tenantId, id, person)))
      return FORBIDDEN;
    return answerChecklist(
      client,
      { tenantId: g.ctx.tenantId, ticketId: id, personId: person, now: new Date() },
      g.data,
    );
  });
  send(reply, out);
}

export function registerPlantTaskRoutes(app: FastifyInstance, pool: Pool): void {
  app.post(P, contract({ body: createPlantTaskSchema, idempotent: true }), (q, r) =>
    create(pool, q, r),
  );
  app.get(P, contract({ query: listPlantTasksQuerySchema }), (q, r) => list(pool, q, r));
  app.get(`${P}/series/:id`, (q, r) => readSeries(pool, q, r));
  app.put(`${P}/series/:id`, contract({ body: editSeriesSchema }), (q, r) => edit(pool, q, r));
  app.post(`${P}/series/:id/stop`, contract({ body: stopSeriesSchema }), (q, r) =>
    stop(pool, q, r),
  );
  app.put(`${P}/:id/checklist`, contract({ body: answerChecklistSchema }), (q, r) =>
    checklist(pool, q, r),
  );
}
