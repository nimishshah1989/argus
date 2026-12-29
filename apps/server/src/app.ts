import { randomUUID } from 'node:crypto';
import Fastify, {
  LogController,
  type FastifyError,
  type FastifyReply,
  type FastifyRequest,
} from 'fastify';
import { SlaInputError } from '@uptimo/domain';
import { apiError } from '@uptimo/shared';
import {
  startJobs,
  reconcileTicket,
  type SlaTicketReconciler,
} from './modules/accountability/index.js';
import {
  badTextStatus,
  isBadTextInput,
  isDbLimitError,
  registerAuthGuard,
  registerHealth,
  registerRateLimits,
  registerReplyCheck,
  registerTextGuard,
  type AppConfig,
} from './kernel/index.js';
import { modules } from './modules/index.js';
import { authenticate, supportAuthenticator, viewAs } from './modules/identity/index.js';
import { passwordChangeEnforced, registerApprovalHook } from './modules/plant/index.js';

/** The app's one error handler: every failure answers in the `apiError` shape. */
export function replyError(error: unknown, request: FastifyRequest, reply: FastifyReply): void {
  if (error instanceof SlaInputError) {
    reply.code(422).send(apiError('validation', error.message, error.code));
    return;
  }
  const statusCode = (error as { statusCode?: number }).statusCode;
  if (statusCode === 429) {
    reply.code(429).send(apiError('rate_limited', 'Too many requests'));
    return;
  }
  if (statusCode !== undefined && statusCode >= 400 && statusCode < 500) {
    const message = error instanceof Error ? error.message : 'Invalid request';
    reply.code(statusCode).send(apiError('validation', message));
    return;
  }
  if (isBadTextInput(error)) {
    // A value Postgres could not read (SQLSTATE 22P02, or a date it cannot hold): the caller's mistake, not a crash (ADR 0240).
    if (badTextStatus(request.params) === 404)
      reply.code(404).send(apiError('not_found', 'Not found'));
    else reply.code(422).send(apiError('validation', 'Invalid request'));
    return;
  }
  if (isDbLimitError(error)) {
    // The request pool's statement or idle-transaction limit. The SQLSTATE and route only: no statement text.
    reply.log.warn(
      {
        event: 'db_limit',
        code: error.code,
        method: request.method,
        route: request.routeOptions.url,
      },
      'database limit reached',
    );
    reply.code(503).send(apiError('internal', 'The database took too long. Try again'));
    return;
  }
  reply.log.error({ err: error }, 'unhandled error');
  reply.code(500).send(apiError('internal', 'Internal error'));
}

const TRUSTED_PROXIES = ['loopback', 'linklocal', 'uniquelocal'];

export async function buildApp(config: AppConfig) {
  const reconcileForJobs: SlaTicketReconciler = (client, tenantId, ticketId, now) =>
    reconcileTicket(client, { tenantId, ticketId, now, boss: config.jobBoss });
  const jobs = config.jobBoss
    ? { boss: config.jobBoss, close: config.jobsHandle?.close ?? (async () => undefined) }
    : await startJobs({
        connectionString: config.databaseUrl ?? config.pool.options.connectionString!,
        pool: config.pool,
        role: 'api',
        reconcileTicket: reconcileForJobs,
        onBossReady: (boss) => {
          config.jobBoss = boss;
        },
      });
  config.jobBoss = jobs.boss;
  const app = Fastify({
    logger: config.logger ?? false,
    // Port 3001 is reachable only from Caddy on the compose network (private address); Caddy overwrites
    // any X-Forwarded-For a visitor sends. Believe the header only from a private or loopback peer,
    // so a request that reaches us from anywhere else is rate-limited by its real address.
    trustProxy: TRUSTED_PROXIES,
    genReqId: () => randomUUID(),
    logController: new LogController({ requestIdLogLabel: 'requestId' }),
    // A path part too long or a bad URL is refused before routing; it still answers in the one error shape.
    frameworkErrors: (error: FastifyError, _request: FastifyRequest, reply: FastifyReply) => {
      reply.code(error.statusCode ?? 400).send(apiError('validation', error.message));
    },
  });
  app.addHook('onSend', async (request, reply) => {
    reply.header('x-request-id', request.id);
  });
  if (process.env.CHECK_REPLIES === '1') registerReplyCheck(app);
  app.addHook('onClose', async () => jobs.close());
  // The guard must stay registered before any route: a route added earlier escapes it.
  const support = supportAuthenticator(config.pool, config.supportKeys);
  registerAuthGuard(
    app,
    async (token, host, call, view) => {
      // A support call is answered as support and nothing else: a view-as header on it is not read.
      if (call) return support(token, host, call);
      const auth = await authenticate(config.pool, token, host);
      return auth && view ? viewAs(config.pool, auth, view) : auth;
    },
    (auth) => passwordChangeEnforced(config.pool, auth.tenantId),
  );
  await registerRateLimits(app, config);
  registerTextGuard(app);
  registerHealth(app, config);
  // Before any route: a hook reaches only the routes added after it (S87, ADR 0349).
  registerApprovalHook(app, config.pool);
  for (const mod of modules) mod.register(app, config);
  app.setErrorHandler(replyError);
  return app;
}
