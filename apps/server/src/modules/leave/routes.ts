import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { Role } from '@uptimo/domain';
import { leaveFileSchema, leaveSignSchema } from '@uptimo/shared/leave';
import {
  contract,
  fieldProblem,
  idOrNotFound,
  NO_BODY,
  refuse,
  withTenant,
  type AppConfig,
} from '../../kernel/index.js';
import { requireAuth } from '../identity/index.js';
import {
  cancelLeaveRequest,
  fileLeave,
  leaveHome,
  leaveTeam,
  mayFileForOthers,
  signLeave,
  type LeaveCall,
  type Outcome,
} from './service.js';

const P = '/api/v1/leave';
const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** The away list reads at most this many days at once. */
const TEAM_MAX_DAYS = 92;

export const leaveTeamQuerySchema = z
  .object({ from: z.string().regex(DAY), to: z.string().regex(DAY) })
  .strict();

const SHARED_REFUSAL = refuse(
  403,
  'forbidden',
  'Sign in as yourself to ask for leave, or ask your supervisor',
);

/** One signed-in call inside the plant's own transaction. */
async function within<T>(
  config: AppConfig,
  request: FastifyRequest,
  reply: FastifyReply,
  work: (call: LeaveCall) => Promise<T>,
): Promise<T | undefined> {
  const ctx = await requireAuth(config.pool, request, reply);
  if (!ctx) return undefined;
  if (ctx.shared || ctx.role === 'board' || ctx.supportGrantId) {
    // A shared floor phone changes person with no PIN, so it could read or file a colleague's leave; the wall board and a
    // support session are nobody of this plant (ADR 0431).
    reply.code(403).send(SHARED_REFUSAL.body);
    return undefined;
  }
  return withTenant(config.pool, ctx.tenantId, (tx) =>
    work({
      tx,
      actor: {
        tenantId: ctx.tenantId,
        loginId: ctx.loginId,
        personId: ctx.personId,
        role: ctx.role as Role,
        shared: ctx.shared,
      },
      boss: config.jobBoss ?? null,
      now: new Date(),
    }),
  );
}

function answer<T>(reply: FastifyReply, out: Outcome<T> | null | undefined, status = 200): void {
  if (out === undefined) return;
  if (out === null) {
    reply.code(404).send(refuse(404, 'not_found', 'No such leave request').body);
    return;
  }
  if (out.refusal) reply.code(out.refusal.status).send(out.refusal.body);
  else reply.code(status).send(out.ok);
}

/** Leave requests (ADR 0431): ask, sign step by step, take back, and who is away. */
export function registerLeaveRoutes(app: FastifyInstance, config: AppConfig): void {
  registerReads(app, config);
  registerWrites(app, config);
}

function registerWrites(app: FastifyInstance, config: AppConfig): void {
  app.post(P, contract({ body: leaveFileSchema }), async (request, reply) => {
    const parsed = leaveFileSchema.safeParse(request.body);
    if (!parsed.success) {
      const p = fieldProblem(parsed.error);
      reply.code(p.status).send(p.body);
      return;
    }
    answer(
      reply,
      await within(config, request, reply, (call) => fileLeave(call, parsed.data)),
      201,
    );
  });

  app.post<{ Params: { id: string } }>(
    `${P}/:id/sign`,
    contract({ body: leaveSignSchema }),
    async (request, reply) => {
      if (!idOrNotFound(reply, request.params.id, 'leave request')) return;
      const parsed = leaveSignSchema.safeParse(request.body);
      if (!parsed.success) {
        const p = fieldProblem(parsed.error);
        reply.code(p.status).send(p.body);
        return;
      }
      answer(
        reply,
        await within(config, request, reply, (call) =>
          signLeave(call, request.params.id, parsed.data),
        ),
      );
    },
  );

  app.post<{ Params: { id: string } }>(`${P}/:id/cancel`, NO_BODY, async (request, reply) => {
    if (!idOrNotFound(reply, request.params.id, 'leave request')) return;
    answer(
      reply,
      await within(config, request, reply, (call) => cancelLeaveRequest(call, request.params.id)),
    );
  });
}

function registerReads(app: FastifyInstance, config: AppConfig): void {
  app.get(P, async (request, reply) => {
    const body = await within(config, request, reply, leaveHome);
    if (body) reply.header('cache-control', 'no-store').send(body);
  });

  app.get(`${P}/team`, contract({ query: leaveTeamQuerySchema }), async (request, reply) => {
    const parsed = leaveTeamQuerySchema.safeParse(request.query);
    const ok =
      parsed.success &&
      parsed.data.from <= parsed.data.to &&
      (Date.parse(parsed.data.to) - Date.parse(parsed.data.from)) / 86_400_000 < TEAM_MAX_DAYS;
    const body = await within(config, request, reply, async (call) => {
      if (!mayFileForOthers(call.actor))
        return { refusal: refuse(403, 'forbidden', 'Only a supervisor or above sees who is away') };
      if (!ok || !parsed.success)
        return {
          refusal: refuse(
            422,
            'validation',
            `Give from and to, at most ${TEAM_MAX_DAYS} days apart`,
            'from',
          ),
        };
      return { ok: await leaveTeam(call, parsed.data) };
    });
    answer(reply, body);
  });
}
