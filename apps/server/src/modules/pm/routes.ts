import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { canAnalytics } from '@uptimo/domain';
import { canPlanPm, canReadPmFigures, canReadPmOccurrences } from '@uptimo/domain/pm-lifecycle';
import {
  PM_OCCURRENCE_COMMANDS,
  pmAssignmentsPutSchema,
  pmCalendarQuerySchema,
  pmAnalysisQuerySchema,
  pmDayQuerySchema,
  pmFiguresQuerySchema,
  pmOccurrenceActionSchema,
  pmOccurrenceCreateSchema,
  pmOccurrenceDateSchema,
  pmOccurrenceQuerySchema,
  type PmOccurrenceCommand,
} from '@uptimo/shared';
import {
  contract,
  idOrNotFound,
  withTenant,
  type AppConfig,
  type AuthContext,
  type Refusal,
} from '../../kernel/index.js';
import type { PoolClient } from 'pg';
import { requireAuth } from '../identity/index.js';
import { actorOf } from '../plant/index.js';
import { setAssignments } from './assignments.js';
import { pmCalendarFor } from './calendar.js';
import { createPmOccurrence, FORBIDDEN, runPmCommand, UNKNOWN } from './commands.js';
import { isRefusal, pmEnv, type PmEnv } from './core.js';
import { pmAnalysisFor } from './analysis.js';
import { pmDayFor } from './day.js';
import { pmFiguresFor } from './figures.js';
import { parsed, pmActor, send } from './http.js';
import { pmNextBestFor } from './next-best.js';
import { registerPmRequestRoutes } from './request-routes.js';
import { registerPmSetupRoutes } from './setup.js';
import { listOccurrences, occurrenceById, type OccurrenceRow } from './repo/occurrences.js';
import { occurrenceHistory, occurrenceReplies } from './view.js';
import { registerPmApprovalGates } from './approval-gates.js';

const BASE = '/api/v1/pm/occurrences';

/** One write in the plant's transaction; the reply is the date as it now is, or the refusal. */
async function write(
  config: AppConfig,
  ctx: AuthContext,
  reply: FastifyReply,
  run: (client: PoolClient, env: PmEnv) => Promise<OccurrenceRow | Refusal>,
): Promise<void> {
  const result = await withTenant(config.pool, ctx.tenantId, async (client) => {
    const env = await pmEnv(client, {
      tenantId: ctx.tenantId,
      now: new Date(),
      boss: config.jobBoss ?? null,
      actor: { loginId: ctx.loginId, personId: ctx.personId, supportGrantId: ctx.supportGrantId },
    });
    const row = await run(client, env);
    return isRefusal(row) ? row : (await occurrenceReplies(client, ctx.tenantId, [row]))[0]!;
  });
  if (isRefusal(result)) send(reply, result);
  else reply.send(result);
}

async function list(config: AppConfig, request: FastifyRequest, reply: FastifyReply) {
  const ctx = await requireAuth(config.pool, request, reply);
  if (!ctx) return;
  if (!canReadPmOccurrences(pmActor(ctx))) return send(reply, FORBIDDEN);
  const query = parsed(pmOccurrenceQuerySchema, request.query, reply);
  if (!query) return;
  const body = await withTenant(config.pool, ctx.tenantId, async (client) => {
    const env = await pmEnv(client, {
      tenantId: ctx.tenantId,
      now: new Date(),
      boss: null,
      actor: { loginId: ctx.loginId, personId: ctx.personId },
    });
    const rows = await listOccurrences(client, ctx.tenantId, query);
    return {
      today: env.today,
      noticeDays: env.noticeDays,
      items: await occurrenceReplies(client, ctx.tenantId, rows),
    };
  });
  reply.send(body);
}

async function detail(config: AppConfig, request: FastifyRequest, reply: FastifyReply) {
  const ctx = await requireAuth(config.pool, request, reply);
  if (!ctx) return;
  if (!canReadPmOccurrences(pmActor(ctx))) return send(reply, FORBIDDEN);
  const { id } = request.params as { id: string };
  if (!idOrNotFound(reply, id, 'PM date')) return;
  const body = await withTenant(config.pool, ctx.tenantId, async (client) => {
    const row = await occurrenceById(client, ctx.tenantId, id);
    if (!row) return null;
    const [occurrence] = await occurrenceReplies(client, ctx.tenantId, [row]);
    return { ...occurrence!, history: await occurrenceHistory(client, ctx.tenantId, id) };
  });
  if (body) reply.send(body);
  else send(reply, UNKNOWN);
}

async function nextBest(config: AppConfig, request: FastifyRequest, reply: FastifyReply) {
  const ctx = await requireAuth(config.pool, request, reply);
  if (!ctx) return;
  if (!canReadPmOccurrences(pmActor(ctx))) return send(reply, FORBIDDEN);
  const { id } = request.params as { id: string };
  if (!idOrNotFound(reply, id, 'PM date')) return;
  const body = await withTenant(config.pool, ctx.tenantId, (client) =>
    pmNextBestFor(client, { tenantId: ctx.tenantId, id, actor: pmActor(ctx), now: new Date() }),
  );
  if (isRefusal(body)) send(reply, body);
  else reply.send(body);
}

async function figures(config: AppConfig, request: FastifyRequest, reply: FastifyReply) {
  const ctx = await requireAuth(config.pool, request, reply);
  if (!ctx) return;
  if (!canReadPmFigures(pmActor(ctx))) return send(reply, FORBIDDEN);
  const query = parsed(pmFiguresQuerySchema, request.query, reply);
  if (!query) return;
  reply.send(
    await withTenant(config.pool, ctx.tenantId, (client) =>
      pmFiguresFor(client, ctx.tenantId, query),
    ),
  );
}

/** PM analytics (ADR 0315): read by whoever may read the planned PM dates (`pm.view`); it names no person. */
async function analysis(config: AppConfig, request: FastifyRequest, reply: FastifyReply) {
  const ctx = await requireAuth(config.pool, request, reply);
  if (!ctx) return;
  if (!canReadPmOccurrences(pmActor(ctx))) return send(reply, FORBIDDEN);
  const query = parsed(pmAnalysisQuerySchema, request.query, reply);
  if (!query) return;
  reply.send(
    await withTenant(config.pool, ctx.tenantId, (client) =>
      pmAnalysisFor(client, ctx.tenantId, query),
    ),
  );
}

/** One day of planned PMs with each person's hours (ADR 0317), for whoever reads the planned PM dates. */
async function day(config: AppConfig, request: FastifyRequest, reply: FastifyReply) {
  const ctx = await requireAuth(config.pool, request, reply);
  if (!ctx) return;
  if (!canReadPmOccurrences(pmActor(ctx))) return send(reply, FORBIDDEN);
  const query = parsed(pmDayQuerySchema, request.query, reply);
  if (!query) return;
  reply.send(
    await withTenant(config.pool, ctx.tenantId, (client) =>
      pmDayFor(client, ctx.tenantId, query.day),
    ),
  );
}

async function create(config: AppConfig, request: FastifyRequest, reply: FastifyReply) {
  const ctx = await requireAuth(config.pool, request, reply);
  if (!ctx) return;
  if (!canPlanPm(pmActor(ctx))) return send(reply, FORBIDDEN);
  const body = parsed(pmOccurrenceCreateSchema, request.body, reply);
  if (!body) return;
  await write(config, ctx, reply, (client, env) => createPmOccurrence(client, env, body));
}

/** The role is checked inside the transaction, against the machine's cell; an unknown id is a 404 for anyone. */
async function command(
  config: AppConfig,
  name: PmOccurrenceCommand,
  request: FastifyRequest,
  reply: FastifyReply,
) {
  const ctx = await requireAuth(config.pool, request, reply);
  if (!ctx) return;
  if (!canReadPmOccurrences(pmActor(ctx))) return send(reply, FORBIDDEN);
  const { id } = request.params as { id: string };
  if (!idOrNotFound(reply, id, 'PM date')) return;
  const dated = name === 'propose-date' || name === 'move';
  const body = parsed(
    dated ? pmOccurrenceDateSchema : pmOccurrenceActionSchema,
    request.body,
    reply,
  ) as { plannedOn?: string; reason?: string } | null;
  if (!body) return;
  await write(config, ctx, reply, (client, env) =>
    runPmCommand(client, env, {
      id,
      command: name,
      actor: pmActor(ctx),
      plannedOn: body.plannedOn,
      reason: body.reason,
    }),
  );
}

async function putAssignments(config: AppConfig, request: FastifyRequest, reply: FastifyReply) {
  const ctx = await requireAuth(config.pool, request, reply);
  if (!ctx) return;
  if (!canPlanPm(pmActor(ctx))) return send(reply, FORBIDDEN);
  const { id } = request.params as { id: string };
  if (!idOrNotFound(reply, id, 'PM date')) return;
  const body = parsed(pmAssignmentsPutSchema, request.body, reply);
  if (!body) return;
  await write(config, ctx, reply, async (client, env) => {
    const occ = await occurrenceById(client, ctx.tenantId, id, 'update');
    if (!occ) return UNKNOWN;
    return (await setAssignments(env, occ, body.assignments, body.reason)) ?? occ;
  });
}

/**
 * `GET /api/v1/pm/calendar?from&to` (ADR 0148): the six weeks of the grid, both ends inclusive, for everyone who
 * reads the analytics (supervisor, head, plant head, admin). The planned PM dates are its truth.
 */
async function calendar(config: AppConfig, request: FastifyRequest, reply: FastifyReply) {
  const ctx = await requireAuth(config.pool, request, reply);
  if (!ctx) return;
  if (!canAnalytics(actorOf(ctx)) && !canReadPmOccurrences(pmActor(ctx)))
    return send(reply, FORBIDDEN);
  const range = parsed(pmCalendarQuerySchema, request.query, reply);
  if (!range) return;
  const body = await withTenant(config.pool, ctx.tenantId, (client) =>
    pmCalendarFor(client, ctx.tenantId, range),
  );
  reply.send(body);
}

/**
 * The planned PM dates (ADR 0095): list, one with its history, the next-best days for a refused one (ADR 0098), a
 * manual date, one POST per move, and the people; the PM figures of a period (ADR 0098) and its PM analytics (ADR 0315);
 * production's requests on a date (ADR 0316); one day with its people's hours (ADR 0317).
 */
export function registerPmRoutes(app: FastifyInstance, config: AppConfig): void {
  app.get('/api/v1/pm/calendar', contract({ query: pmCalendarQuerySchema }), (request, reply) =>
    calendar(config, request, reply),
  );
  app.get(BASE, contract({ query: pmOccurrenceQuerySchema }), (request, reply) =>
    list(config, request, reply),
  );
  app.get(`${BASE}/:id`, (request, reply) => detail(config, request, reply));
  app.get(`${BASE}/:id/next-best`, (request, reply) => nextBest(config, request, reply));
  app.post(BASE, contract({ body: pmOccurrenceCreateSchema }), (request, reply) =>
    create(config, request, reply),
  );
  for (const name of PM_OCCURRENCE_COMMANDS)
    app.post(
      `${BASE}/:id/${name}`,
      contract({
        body:
          name === 'propose-date' || name === 'move'
            ? pmOccurrenceDateSchema
            : pmOccurrenceActionSchema,
      }),
      (request, reply) => command(config, name, request, reply),
    );
  registerPmApprovalGates(app);
  app.put(`${BASE}/:id/assignments`, contract({ body: pmAssignmentsPutSchema }), (request, reply) =>
    putAssignments(config, request, reply),
  );
  app.get('/api/v1/pm/figures', contract({ query: pmFiguresQuerySchema }), (request, reply) =>
    figures(config, request, reply),
  );
  app.get('/api/v1/pm/analysis', contract({ query: pmAnalysisQuerySchema }), (request, reply) =>
    analysis(config, request, reply),
  );
  app.get('/api/v1/pm/day', contract({ query: pmDayQuerySchema }), (request, reply) =>
    day(config, request, reply),
  );
  registerPmRequestRoutes(app, config);
  registerPmSetupRoutes(app, config);
}
