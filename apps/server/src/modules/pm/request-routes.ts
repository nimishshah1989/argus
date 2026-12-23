import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { canAnswerPmRequest, canAskOnPm, canReadPmRequests } from '@uptimo/domain/pm-requests';
import type { ActorContext } from '@uptimo/domain';
import {
  pmCheckTickSchema,
  pmRequestAnswerSchema,
  pmRequestCreateSchema,
  pmRequestsQuerySchema,
} from '@uptimo/shared';
import {
  actingRefusal,
  contract,
  idOrNotFound,
  withTenant,
  type AppConfig,
  type AuthContext,
  type Refusal,
} from '../../kernel/index.js';
import { requireAuth } from '../identity/index.js';
import { FORBIDDEN } from './commands.js';
import { checksFor, tickCheck } from './checks.js';
import { isRefusal, pmEnv, type PmEnv } from './core.js';
import { parsed, pmActor, send } from './http.js';
import { addRequest, answerRequest, requestItemFor, upcomingFor, type Reader } from './requests.js';

/** One transaction in the login's plant, with who asks and the plant's day. */
const inPlant = <T>(
  config: AppConfig,
  ctx: AuthContext,
  run: (reader: Reader, env: PmEnv) => Promise<T>,
): Promise<T> =>
  withTenant(config.pool, ctx.tenantId, async (client) => {
    const env = await pmEnv(client, {
      tenantId: ctx.tenantId,
      now: new Date(),
      boss: null,
      actor: { loginId: ctx.loginId, personId: ctx.personId, supportGrantId: ctx.supportGrantId },
    });
    return run({ client, tenantId: ctx.tenantId, actor: pmActor(ctx), signer: ctx }, env);
  });

/** The sign-in, or null once it has been refused: nobody signed in, or a role that may not do this at all. */
async function allowed(
  config: AppConfig,
  request: FastifyRequest,
  reply: FastifyReply,
  may: (actor: ActorContext) => boolean,
): Promise<AuthContext | null> {
  const ctx = await requireAuth(config.pool, request, reply);
  if (!ctx) return null;
  if (may(pmActor(ctx))) return ctx;
  send(reply, FORBIDDEN);
  return null;
}

/** Every role of the plant reads the coming PMs, as it reads the live state: machine, day and the requests. */
async function upcoming(config: AppConfig, request: FastifyRequest, reply: FastifyReply) {
  const ctx = await allowed(config, request, reply, canReadPmRequests);
  if (!ctx) return;
  reply.send(await inPlant(config, ctx, (reader, env) => upcomingFor(reader, env)));
}

async function requests(config: AppConfig, request: FastifyRequest, reply: FastifyReply) {
  const ctx = await allowed(config, request, reply, canReadPmRequests);
  if (!ctx) return;
  const query = parsed(pmRequestsQuerySchema, request.query, reply);
  if (!query) return;
  reply.send({ item: await inPlant(config, ctx, (reader) => requestItemFor(reader, query)) });
}

/** A write by the person acting on this phone; a shared phone with nobody chosen is asked who first. */
async function write<T extends object>(
  config: AppConfig,
  at: { ctx: AuthContext; reply: FastifyReply },
  run: (reader: Reader, env: PmEnv, personId: string) => Promise<T | Refusal>,
) {
  const { ctx, reply } = at;
  const acting = actingRefusal(ctx, undefined, 'person');
  if (acting) return send(reply, acting);
  const result = await inPlant(config, ctx, (reader, env) => run(reader, env, ctx.personId!));
  if (isRefusal(result)) send(reply, result);
  else reply.send(result);
}

async function ask(config: AppConfig, request: FastifyRequest, reply: FastifyReply) {
  const ctx = await allowed(config, request, reply, (actor) =>
    canAskOnPm(actor, actor.cell ?? null),
  );
  if (!ctx) return;
  const { id } = request.params as { id: string };
  if (!idOrNotFound(reply, id, 'PM date')) return;
  const body = parsed(pmRequestCreateSchema, request.body, reply);
  if (!body) return;
  await write(config, { ctx, reply }, (reader, env, personId) =>
    addRequest(env, reader, { id, personId, text: body.text }),
  );
}

async function answer(config: AppConfig, request: FastifyRequest, reply: FastifyReply) {
  const ctx = await allowed(config, request, reply, canAnswerPmRequest);
  if (!ctx) return;
  const { id, requestId } = request.params as { id: string; requestId: string };
  if (!idOrNotFound(reply, id, 'PM date') || !idOrNotFound(reply, requestId, 'request')) return;
  const body = parsed(pmRequestAnswerSchema, request.body, reply);
  if (!body) return;
  await write(config, { ctx, reply }, (reader, env, personId) =>
    answerRequest(env, reader, { id, requestId, personId, answer: body.answer }),
  );
}

/** Today's checks this login may tick (ADR 0278); a login that ticks none reads an empty list. */
async function checks(config: AppConfig, request: FastifyRequest, reply: FastifyReply) {
  const ctx = await allowed(config, request, reply, canReadPmRequests);
  if (!ctx) return;
  reply.send(await inPlant(config, ctx, (reader, env) => checksFor(reader, env.today)));
}

async function tick(config: AppConfig, request: FastifyRequest, reply: FastifyReply) {
  const ctx = await allowed(config, request, reply, canReadPmRequests);
  if (!ctx) return;
  const body = parsed(pmCheckTickSchema, request.body, reply);
  if (!body) return;
  await write(config, { ctx, reply }, (reader, env, personId) =>
    tickCheck(env, reader, { ...body, personId }),
  );
}

/**
 * What the Floor reads and writes on PMs: production's requests on a planned one (ADR 0316), and the checks ticked at
 * the machine (ADR 0278).
 */
export function registerPmRequestRoutes(app: FastifyInstance, config: AppConfig): void {
  const P = '/api/v1/pm';
  app.get(`${P}/upcoming`, (request, reply) => upcoming(config, request, reply));
  app.get(`${P}/checks`, (request, reply) => checks(config, request, reply));
  app.post(`${P}/checks`, contract({ body: pmCheckTickSchema }), (request, reply) =>
    tick(config, request, reply),
  );
  app.get(`${P}/requests`, contract({ query: pmRequestsQuerySchema }), (request, reply) =>
    requests(config, request, reply),
  );
  app.post(
    `${P}/occurrences/:id/requests`,
    contract({ body: pmRequestCreateSchema }),
    (request, reply) => ask(config, request, reply),
  );
  app.put(
    `${P}/occurrences/:id/requests/:requestId`,
    contract({ body: pmRequestAnswerSchema }),
    (request, reply) => answer(config, request, reply),
  );
}
