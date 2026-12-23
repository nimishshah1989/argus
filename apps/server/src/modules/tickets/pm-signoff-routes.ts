import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Pool } from 'pg';
import { apiError, isUuid, pmSignoffWriteSchema, type PmSignoffReply } from '@uptimo/shared';
import { contract, fieldProblem, refuse, withTenant, type Refusal } from '../../kernel/index.js';
import { peopleByIds, requireAuth } from '../identity/index.js';
import { audit } from '../ops/index.js';
import { mayEverSignPm, pmSignProblem } from './pm-signoff.js';
import { pmSignTarget, savePmSignature, type PmSignMiss } from './repo/pm-signoff.js';

const MISSES: Record<PmSignMiss, Refusal> = {
  missing: refuse(404, 'not_found', 'Unknown ticket'),
  'not-pm': refuse(409, 'conflict', 'Only a PM job has a PM report to sign'),
  'not-filed': refuse(409, 'conflict', 'This PM report is not filed yet'),
  'before-signoff': refuse(
    409,
    'conflict',
    'This PM report was filed before sign-off was in the app',
  ),
};

type Auth = NonNullable<Awaited<ReturnType<typeof requireAuth>>>;

async function sign(
  pool: Pool,
  ctx: Auth,
  ticketId: string,
  body: { as: 'maintenance' | 'production' | 'review'; remarks?: string },
): Promise<PmSignoffReply | Refusal> {
  return withTenant(pool, ctx.tenantId, async (tx) => {
    const target = await pmSignTarget(tx, ctx.tenantId, ticketId);
    if (typeof target === 'string') return MISSES[target];
    const problem = pmSignProblem(target.signoffs, body.as, ctx);
    if (problem)
      return refuse(
        problem.status,
        problem.status === 403 ? 'forbidden' : 'conflict',
        problem.message,
      );
    const personId = ctx.personId as string;
    const name = (await peopleByIds(tx, ctx.tenantId, [personId]))[0]?.name ?? personId;
    const remarks = body.remarks?.trim();
    const signature = {
      personId,
      name,
      at: new Date().toISOString(),
      ...(remarks ? { remarks } : {}),
    };
    await savePmSignature(tx, {
      tenantId: ctx.tenantId,
      reportId: target.reportId,
      slot: body.as,
      signature,
    });
    await audit.record(tx, {
      tenantId: ctx.tenantId,
      loginId: ctx.loginId,
      action: 'ticket.pm_signoff',
      entity: 'ticket',
      entityId: ticketId,
      before: null,
      after: { as: body.as, personId, ...(remarks ? { remarks } : {}) },
    });
    return { signoffs: { ...target.signoffs, [body.as]: signature } };
  });
}

/**
 * POST /api/v1/tickets/:id/pm-signoff (ADR 0276 rule 5): one person signs one place on a filed PM report: the
 * maintenance supervisor, production taking the machine back (the handover), or the review with remarks.
 */
async function postPmSignoff(
  pool: Pool,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<void> {
  const ctx = await requireAuth(pool, request, reply);
  if (!ctx) return;
  if (!mayEverSignPm(ctx)) {
    reply.code(403).send(apiError('forbidden', 'This login does not sign PM reports'));
    return;
  }
  const id = (request.params as { id: string }).id;
  if (!isUuid(id)) {
    reply.code(404).send(apiError('not_found', 'Unknown ticket'));
    return;
  }
  const parsed = pmSignoffWriteSchema.safeParse(request.body);
  if (!parsed.success) {
    const { status, body } = fieldProblem(parsed.error);
    reply.code(status).send(body);
    return;
  }
  const outcome = await sign(pool, ctx, id, parsed.data);
  if ('status' in outcome && 'body' in outcome) reply.code(outcome.status).send(outcome.body);
  else reply.send(outcome);
}

export function registerPmSignoffRoutes(app: FastifyInstance, pool: Pool): void {
  app.post(
    '/api/v1/tickets/:id/pm-signoff',
    contract({ body: pmSignoffWriteSchema }),
    (request, reply) => postPmSignoff(pool, request, reply),
  );
}
