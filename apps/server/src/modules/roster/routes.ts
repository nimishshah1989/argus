import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Pool, PoolClient } from 'pg';
import type { z } from 'zod';
import {
  canApprovePlanner,
  canEditPlanner,
  canSetUpPlanner,
  canViewPlanner,
} from '@uptimo/domain/roster';
import {
  plannerChangesSchema,
  plannerPersonUpdateSchema,
  plannerPlanCreateSchema,
  plannerPositionCreateSchema,
  plannerPositionUpdateSchema,
  plannerSettingsSchema,
  type PlannerBoardReply,
} from '@uptimo/shared';
import {
  contract,
  fieldProblem,
  idOrNotFound,
  NO_BODY,
  refuse,
  withTenant,
} from '../../kernel/index.js';
import { requireAuth, rosterNames } from '../identity/index.js';
import { actorOf, forbidden, plantToday } from '../plant/index.js';
import { loadBoard } from './board.js';
import { changeBoard } from './changes.js';
import {
  approveSavedPlan,
  listPlans,
  loadPlan,
  lockPlan,
  placementsOf,
  removePlan,
  savePlan,
  wirePlan,
} from './plans.js';
import { approvalWithMark, lockedPlanOn, planById } from './repo/plans.js';
import { lockBoard } from './repo.js';
import { changePerson, changePosition, createPosition, saveSettings } from './setup.js';

type Db = Pick<PoolClient, 'query'>;
type Ctx = NonNullable<Awaited<ReturnType<typeof requireAuth>>>;
type May = (ctx: ReturnType<typeof actorOf>) => boolean;
interface Outcome {
  status: number;
  body: unknown;
}

const P = '/api/v1/planner';

/** The signed-in login, if it may do this; otherwise the 401 or 403 is already sent. */
async function allowed(
  pool: Pool,
  request: FastifyRequest,
  reply: FastifyReply,
  may: May,
): Promise<Ctx | null> {
  const ctx = await requireAuth(pool, request, reply);
  if (!ctx) return null;
  if (!may(actorOf(ctx))) {
    forbidden(reply);
    return null;
  }
  return ctx;
}

function parsed<S extends z.ZodTypeAny>(
  schema: S,
  body: unknown,
  reply: FastifyReply,
): z.infer<S> | null {
  const result = schema.safeParse(body ?? {});
  if (result.success) return result.data;
  const { status, body: problem } = fieldProblem(result.error);
  reply.code(status).send(problem);
  return null;
}

const send = (reply: FastifyReply, outcome: Outcome) =>
  reply.code(outcome.status).send(outcome.body);

async function approverName(tx: Db, tenantId: string, id: string | null): Promise<string | null> {
  return id ? ((await rosterNames(tx, tenantId, [id])).get(id) ?? null) : null;
}

async function boardReply(tx: Db, ctx: Ctx): Promise<PlannerBoardReply> {
  const loaded = await loadBoard(tx, ctx.tenantId);
  const approval = await approvalWithMark(tx, ctx.tenantId, loaded.fingerprint);
  const locked = await lockedPlanOn(tx, ctx.tenantId, await plantToday(tx, ctx.tenantId));
  const actor = actorOf(ctx);
  return {
    shifts: loaded.shifts,
    rules: loaded.rules,
    machines: loaded.machines,
    positions: loaded.positions,
    people: loaded.people,
    placements: loaded.placements.map(({ positionId, shiftCode, personId, hours }) => ({
      positionId,
      shiftCode,
      personId,
      hours,
    })),
    fingerprint: loaded.fingerprint,
    approval: approval?.approvedAt
      ? {
          id: approval.id,
          name: approval.name,
          by: await approverName(tx, ctx.tenantId, approval.approvedById),
          at: approval.approvedAt.toISOString(),
        }
      : null,
    lockedPlan:
      locked?.validFrom && locked.validTo
        ? { id: locked.id, name: locked.name, validFrom: locked.validFrom, validTo: locked.validTo }
        : null,
    may: {
      edit: canEditPlanner(actor),
      approve: canApprovePlanner(actor),
      settings: canSetUpPlanner(actor),
    },
  };
}

/**
 * The board as one consistent read: it waits for any change in flight, which holds the planner lock until it commits,
 * so settings, people, positions and placements all come from the same moment.
 */
async function readBoard(tx: Db, ctx: Ctx) {
  await lockBoard(tx, ctx.tenantId);
  return boardReply(tx, ctx);
}

/** The board and the one command that changes it. */
function registerBoard(app: FastifyInstance, pool: Pool): void {
  app.get(`${P}/board`, async (request, reply) => {
    const ctx = await allowed(pool, request, reply, canViewPlanner);
    if (!ctx) return;
    reply.send(await withTenant(pool, ctx.tenantId, (tx) => readBoard(tx, ctx)));
  });

  app.post(`${P}/changes`, contract({ body: plannerChangesSchema }), async (request, reply) => {
    const ctx = await allowed(pool, request, reply, canEditPlanner);
    if (!ctx) return;
    const body = parsed(plannerChangesSchema, request.body, reply);
    if (!body) return;
    const result = await withTenant(pool, ctx.tenantId, (tx) => changeBoard(tx, ctx, body));
    // A refused change is an answer, not a fault: 200 with `applied: false` and every reason.
    reply.send(result);
  });
}

/** Positions, a person's planner details, and the shifts and rules. */
function registerSetup(app: FastifyInstance, pool: Pool): void {
  app.post(
    `${P}/positions`,
    contract({ body: plannerPositionCreateSchema }),
    async (request, reply) => {
      const ctx = await allowed(pool, request, reply, canSetUpPlanner);
      if (!ctx) return;
      const body = parsed(plannerPositionCreateSchema, request.body, reply);
      if (!body) return;
      send(reply, await withTenant(pool, ctx.tenantId, (tx) => createPosition(tx, ctx, body)));
    },
  );

  app.patch(
    `${P}/positions/:id`,
    contract({ body: plannerPositionUpdateSchema }),
    async (request, reply) => {
      const ctx = await allowed(pool, request, reply, canSetUpPlanner);
      if (!ctx) return;
      const { id } = request.params as { id: string };
      if (!idOrNotFound(reply, id, 'position')) return;
      const body = parsed(plannerPositionUpdateSchema, request.body, reply);
      if (!body) return;
      send(reply, await withTenant(pool, ctx.tenantId, (tx) => changePosition(tx, ctx, id, body)));
    },
  );

  app.patch(
    `${P}/people/:id`,
    contract({ body: plannerPersonUpdateSchema }),
    async (request, reply) => {
      const ctx = await allowed(pool, request, reply, canEditPlanner);
      if (!ctx) return;
      const { id } = request.params as { id: string };
      if (!idOrNotFound(reply, id, 'person')) return;
      const body = parsed(plannerPersonUpdateSchema, request.body, reply);
      if (!body) return;
      send(reply, await withTenant(pool, ctx.tenantId, (tx) => changePerson(tx, ctx, id, body)));
    },
  );

  app.put(`${P}/settings`, contract({ body: plannerSettingsSchema }), async (request, reply) => {
    const ctx = await allowed(pool, request, reply, canSetUpPlanner);
    if (!ctx) return;
    const body = parsed(plannerSettingsSchema, request.body, reply);
    if (!body) return;
    send(reply, await withTenant(pool, ctx.tenantId, (tx) => saveSettings(tx, ctx, body)));
  });
}

interface PlanStep {
  method: 'post' | 'delete' | 'get';
  path: string;
  may: May;
  run: (tx: Db, ctx: Ctx, id: string) => Promise<Outcome>;
}

/** One step on a saved plan, named by the id in the path. */
function planStep(app: FastifyInstance, pool: Pool, step: PlanStep): void {
  app[step.method](`${P}/plans/:id${step.path}`, NO_BODY, async (request, reply) => {
    const ctx = await allowed(pool, request, reply, step.may);
    if (!ctx) return;
    const { id } = request.params as { id: string };
    if (!idOrNotFound(reply, id, 'plan')) return;
    send(reply, await withTenant(pool, ctx.tenantId, (tx) => step.run(tx, ctx, id)));
  });
}

const PLAN_STEPS: readonly PlanStep[] = [
  {
    method: 'get',
    path: '',
    may: canViewPlanner,
    run: async (tx, ctx, id) => {
      const row = await planById(tx, ctx.tenantId, id);
      if (!row) return refuse(404, 'not_found', 'Unknown plan', 'id');
      const plan = await wirePlan(tx, ctx.tenantId, row);
      return { status: 200, body: { ...plan, placements: placementsOf(row.placements) } };
    },
  },
  {
    method: 'delete',
    path: '',
    may: canEditPlanner,
    run: (tx, ctx, id) => removePlan(tx, ctx, id),
  },
  {
    method: 'post',
    path: '/load',
    may: canEditPlanner,
    run: (tx, ctx, id) => loadPlan(tx, ctx, id),
  },
  {
    method: 'post',
    path: '/approve',
    may: canApprovePlanner,
    run: (tx, ctx, id) => approveSavedPlan(tx, ctx, id),
  },
  {
    method: 'post',
    path: '/lock',
    may: canApprovePlanner,
    run: (tx, ctx, id) => lockPlan(tx, ctx, id, true),
  },
  {
    method: 'post',
    path: '/unlock',
    may: canApprovePlanner,
    run: (tx, ctx, id) => lockPlan(tx, ctx, id, false),
  },
];

/** Saved plans: save, look, compare (the detail carries the placements), load, approve, lock. */
function registerPlans(app: FastifyInstance, pool: Pool): void {
  app.get(`${P}/plans`, async (request, reply) => {
    const ctx = await allowed(pool, request, reply, canViewPlanner);
    if (!ctx) return;
    reply.send(await withTenant(pool, ctx.tenantId, (tx) => listPlans(tx, ctx.tenantId)));
  });

  app.post(`${P}/plans`, contract({ body: plannerPlanCreateSchema }), async (request, reply) => {
    const ctx = await requireAuth(pool, request, reply);
    if (!ctx) return;
    const actor = actorOf(ctx);
    if (!canEditPlanner(actor) && !canApprovePlanner(actor)) return forbidden(reply);
    const body = parsed(plannerPlanCreateSchema, request.body, reply);
    if (!body) return;
    if (!(body.approve ? canApprovePlanner(actor) : canEditPlanner(actor))) return forbidden(reply);
    if (body.approve && !ctx.personId)
      return send(reply, refuse(409, 'conflict', 'An approval needs a personal login with a name'));
    const outcome = await withTenant(pool, ctx.tenantId, (tx) => savePlan(tx, ctx, body));
    send(reply, outcome.status === 200 ? { status: 201, body: outcome.body } : outcome);
  });

  for (const step of PLAN_STEPS) planStep(app, pool, step);
}

export function registerPlannerRoutes(app: FastifyInstance, pool: Pool): void {
  registerBoard(app, pool);
  registerSetup(app, pool);
  registerPlans(app, pool);
}
