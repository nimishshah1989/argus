import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { PoolClient } from 'pg';
import {
  EMERGENCY_POLL_SECONDS,
  emergencyChainSchema,
  emergencyCloseSchema,
  emergencyKindSchema,
  emergencyRaiseSchema,
  type EmergencyChain,
  type EmergencyList,
  type EmergencySettings,
} from '@uptimo/shared';
import {
  canCloseEmergency,
  canRaiseEmergency,
  canRespondEmergency,
  canSetEmergencyChain,
  type Role,
} from '@uptimo/domain';
import {
  contract,
  fieldProblem,
  idOrNotFound,
  NO_BODY,
  refuse,
  withTenant,
  type AppConfig,
  type AuthContext,
} from '../../kernel/index.js';
import { alertPeople, requireAuth } from '../identity/index.js';
import { peopleWithPush } from '../notifications/index.js';
import { upsertSetting } from '../plant/index.js';
import { audit } from '../ops/index.js';
import { anyCellChain, CHAIN_KEY, loadChain } from './chain.js';
import { emergenciesSince, emergencyById, openEmergencies } from './repo.js';
import { close, mistake, pickKind, raise, respond, type Call, type Outcome } from './service.js';
import { detailOf, grantee, mayRead, mayReadLog, viewsOf, type Actor } from './view.js';

const P = '/api/v1/emergencies';
const SETTINGS = '/api/v1/settings/emergency';
/** The log reads back this far by default, and never more than this many rows. */
const LOG_DAYS = 365;
const LOG_LIMIT = 500;

const actorOf = (ctx: AuthContext): Actor => ({
  tenantId: ctx.tenantId,
  loginId: ctx.loginId,
  personId: ctx.personId,
  role: ctx.role as Role,
  grants: ctx.grants,
});

function send(reply: FastifyReply, status: number, body: unknown): void {
  reply.code(status).send(body);
}

/**
 * Holds any right of the button (ADR 0130): every built-in role does; a plant-made role with none of them is refused
 * every emergency route, before its body or its id is looked at. Its people still get the push: the rounds go by
 * who is on site, not by role.
 */
const anyRight = (actor: Actor): boolean => {
  const g = grantee(actor);
  return canRaiseEmergency(g) || canRespondEmergency(g) || canCloseEmergency(g);
};

/** One signed-in call by a login holding a right of the button, inside the plant's own transaction. */
async function within<T>(
  config: AppConfig,
  request: FastifyRequest,
  reply: FastifyReply,
  work: (tx: PoolClient, actor: Actor) => Promise<T>,
): Promise<T | undefined> {
  const ctx = await requireAuth(config.pool, request, reply);
  if (!ctx) return undefined;
  const actor = actorOf(ctx);
  if (!anyRight(actor)) {
    const no = refuse(403, 'forbidden', 'Your role cannot use the emergency button');
    send(reply, no.status, no.body);
    return undefined;
  }
  return withTenant(config.pool, ctx.tenantId, (tx) => work(tx, actor));
}

/** The body, checked once the caller is known to hold a right, so a login with none is refused (403) first. */
function withBody<T>(
  schema: {
    safeParse: (
      raw: unknown,
    ) => { success: true; data: T } | { success: false; error: Parameters<typeof fieldProblem>[0] };
  },
  raw: unknown,
  work: (body: T) => Promise<Outcome<string>>,
): Promise<Outcome<string>> {
  const result = schema.safeParse(raw);
  return result.success
    ? work(result.data)
    : Promise.resolve({ refusal: fieldProblem(result.error) });
}

/** A write, then the emergency as it now stands. */
async function write(
  call: { config: AppConfig; request: FastifyRequest; reply: FastifyReply; status?: number },
  work: (c: Call) => Promise<Outcome<string>>,
): Promise<void> {
  const { config, request, reply } = call;
  const done = await within(
    config,
    request,
    reply,
    async (tx, actor): Promise<Outcome<unknown>> => {
      const outcome = await work({ tx, actor, boss: config.jobBoss ?? null, now: new Date() });
      if (outcome.refusal) return { refusal: outcome.refusal };
      return { ok: await detailOf(tx, actor, outcome.ok) };
    },
  );
  if (!done) return;
  if (done.refusal) send(reply, done.refusal.status, done.refusal.body);
  else send(reply, call.status ?? 200, done.ok);
}

function parsed<T>(
  reply: FastifyReply,
  result:
    { success: true; data: T } | { success: false; error: Parameters<typeof fieldProblem>[0] },
): T | undefined {
  if (result.success) return result.data;
  const problem = fieldProblem(result.error);
  send(reply, problem.status, problem.body);
  return undefined;
}

async function settingsReply(tx: PoolClient, tenantId: string): Promise<EmergencySettings> {
  const chain = await loadChain(tx, tenantId);
  const people = await alertPeople(tx, tenantId);
  const ids = [...new Set(people.map((p) => p.id))];
  const push = await peopleWithPush(tx, tenantId, ids);
  const firstOf = new Map<string, (typeof people)[number]>();
  for (const p of people) if (!firstOf.has(p.id)) firstOf.set(p.id, p);
  const inChain = [...anyCellChain(chain, people)];
  return {
    chain,
    people: [...firstOf.values()].map((p) => ({
      id: p.id,
      name: p.name,
      role: p.role,
      cell: p.cell,
      push: push.has(p.id),
    })),
    readiness: {
      inChain: inChain.length,
      withPush: inChain.filter((id) => push.has(id)).length,
      noPush: inChain
        .filter((id) => !push.has(id))
        .map((id) => ({ id, name: firstOf.get(id)?.name ?? '' })),
    },
  };
}

function registerReads(app: FastifyInstance, config: AppConfig): void {
  // Every signed-in screen asks this every few seconds: it turns any page, and the wall board, red.
  app.get(`${P}/active`, async (request, reply) => {
    const body = await within(config, request, reply, async (tx, actor) => ({
      emergencies: await viewsOf(tx, actor, await openEmergencies(tx, actor.tenantId)),
      pollSeconds: EMERGENCY_POLL_SECONDS,
    }));
    if (body) reply.header('cache-control', 'no-store').send(body);
  });

  app.get<{ Querystring: { from?: string } }>(P, async (request, reply) => {
    const body = await within(
      config,
      request,
      reply,
      async (tx, actor): Promise<Outcome<EmergencyList>> => {
        if (!(await mayReadLog(tx, actor)))
          return { refusal: refuse(403, 'forbidden', 'Your role cannot read the emergency log') };
        const asked = request.query.from ? new Date(request.query.from) : null;
        const from =
          asked && !Number.isNaN(asked.getTime())
            ? asked
            : new Date(Date.now() - LOG_DAYS * 24 * 60 * 60 * 1000);
        const rows = await emergenciesSince(tx, actor.tenantId, from, LOG_LIMIT);
        return { ok: { rows: await viewsOf(tx, actor, rows) } };
      },
    );
    if (!body) return;
    if (body.refusal) send(reply, body.refusal.status, body.refusal.body);
    else reply.send(body.ok);
  });

  app.get<{ Params: { id: string } }>(`${P}/:id`, async (request, reply) => {
    const { id } = request.params;
    if (!idOrNotFound(reply, id, 'emergency')) return;
    const body = await within(config, request, reply, async (tx, actor) => {
      const row = await emergencyById(tx, actor.tenantId, id);
      if (!row || !mayRead(actor, row, await loadChain(tx, actor.tenantId))) return null;
      return detailOf(tx, actor, id);
    });
    if (body === undefined) return;
    if (!body) send(reply, 404, refuse(404, 'not_found', 'Unknown emergency', 'id').body);
    else reply.send(body);
  });
}

/** The id in the path, or a 404 already sent. */
function idOf(request: FastifyRequest, reply: FastifyReply): string | null {
  const { id } = request.params as { id: string };
  return idOrNotFound(reply, id, 'emergency') ? id : null;
}

function registerWrites(app: FastifyInstance, config: AppConfig): void {
  app.post(P, contract({ body: emergencyRaiseSchema }), async (request, reply) => {
    await write({ config, request, reply, status: 201 }, (c) =>
      withBody(emergencyRaiseSchema, request.body, (body) => raise(c, body)),
    );
  });
  app.post(`${P}/:id/kind`, contract({ body: emergencyKindSchema }), async (request, reply) => {
    const id = idOf(request, reply);
    if (id)
      await write({ config, request, reply }, (c) =>
        withBody(emergencyKindSchema, request.body, (body) => pickKind(c, id, body.kind)),
      );
  });
  app.post(`${P}/:id/respond`, NO_BODY, async (request, reply) => {
    const id = idOf(request, reply);
    if (id) await write({ config, request, reply }, (c) => respond(c, id));
  });
  app.post(`${P}/:id/mistake`, NO_BODY, async (request, reply) => {
    const id = idOf(request, reply);
    if (id) await write({ config, request, reply }, (c) => mistake(c, id));
  });
  app.post(`${P}/:id/close`, contract({ body: emergencyCloseSchema }), async (request, reply) => {
    const id = idOf(request, reply);
    if (id)
      await write({ config, request, reply }, (c) =>
        withBody(emergencyCloseSchema, request.body, (body) => close(c, id, body)),
      );
  });
}

function registerSettings(app: FastifyInstance, config: AppConfig): void {
  const forbidden = refuse(
    403,
    'forbidden',
    'Only the plant head or an admin sets the emergency chain',
  );

  app.get(SETTINGS, async (request, reply) => {
    const body = await within(config, request, reply, async (tx, actor) =>
      canSetEmergencyChain(actor) ? settingsReply(tx, actor.tenantId) : null,
    );
    if (body === undefined) return;
    if (!body) send(reply, forbidden.status, forbidden.body);
    else reply.send(body);
  });

  app.put(SETTINGS, contract({ body: emergencyChainSchema }), async (request, reply) => {
    const ctx = await requireAuth(config.pool, request, reply);
    if (!ctx) return;
    const actor = actorOf(ctx);
    if (!canSetEmergencyChain(actor)) return send(reply, forbidden.status, forbidden.body);
    const chain = parsed(reply, emergencyChainSchema.safeParse(request.body));
    if (!chain) return;
    const body = await withTenant(config.pool, ctx.tenantId, async (tx) => {
      const known = new Set((await alertPeople(tx, ctx.tenantId)).map((p) => p.id));
      const stranger = [...chain.safetyOfficers, ...chain.backupPeople].find(
        (id) => !known.has(id),
      );
      if (stranger)
        return refuse(
          422,
          'validation',
          'Pick people who have a login of their own',
          'safetyOfficers',
        );
      const before: EmergencyChain = await loadChain(tx, ctx.tenantId);
      const clean: EmergencyChain = {
        ...chain,
        safetyOfficers: [...new Set(chain.safetyOfficers)],
        backupPeople: [...new Set(chain.backupPeople)],
        backupRoles: [...new Set(chain.backupRoles)],
      };
      await upsertSetting(tx, ctx.tenantId, CHAIN_KEY, clean);
      await audit.record(tx, {
        tenantId: ctx.tenantId,
        loginId: ctx.loginId,
        action: 'emergency_chain.update',
        entity: 'setting',
        before,
        after: clean,
        supportGrantId: ctx.supportGrantId,
      });
      return { ok: await settingsReply(tx, ctx.tenantId) };
    });
    if ('ok' in body) reply.send(body.ok);
    else send(reply, body.status, body.body);
  });
}

/** The emergency button's routes (ADR 0185). */
export function registerSafetyRoutes(app: FastifyInstance, config: AppConfig): void {
  registerReads(app, config);
  registerWrites(app, config);
  registerSettings(app, config);
}
