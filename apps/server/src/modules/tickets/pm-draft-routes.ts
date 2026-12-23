import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Pool } from 'pg';
import { canWork } from '@uptimo/domain';
import { apiError, isUuid, pmDraftWriteSchema } from '@uptimo/shared';
import { contract, fieldProblem, refuse, withTenant, type Refusal } from '../../kernel/index.js';
import { requireAuth } from '../identity/index.js';
import { actorOf } from '../plant/index.js';
import { pmDraftTarget, savePmDraft, type PmDraftTarget } from './repo/pm-draft.js';

const REFUSALS: Record<Exclude<PmDraftTarget, 'open'>, Refusal> = {
  missing: refuse(404, 'not_found', 'Unknown ticket'),
  'not-pm': refuse(409, 'conflict', 'Only a PM job has a PM report to save'),
  ended: refuse(409, 'conflict', 'This PM job has ended; its report is already filed'),
};
const NOT_YOURS = 'Only maintenance can fill in a PM report';

/**
 * PUT /api/v1/tickets/:id/pm-draft (ADR 0276 rule 4): saves the PM report as it is filled, on an open PM job. The whole
 * draft is written each time; it is not checked against the plan (the close is) and never closes the job.
 */
async function putPmDraft(pool: Pool, request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await requireAuth(pool, request, reply);
  if (!ctx) return;
  if (!canWork(actorOf(ctx))) {
    reply.code(403).send(apiError('forbidden', NOT_YOURS));
    return;
  }
  const id = (request.params as { id: string }).id;
  if (!isUuid(id)) {
    reply.code(404).send(REFUSALS.missing.body);
    return;
  }
  const parsed = pmDraftWriteSchema.safeParse(request.body);
  if (!parsed.success) {
    const { status, body } = fieldProblem(parsed.error);
    reply.code(status).send(body);
    return;
  }
  const outcome = await withTenant(pool, ctx.tenantId, async (tx) => {
    const target = await pmDraftTarget(tx, ctx.tenantId, id);
    if (target !== 'open') return REFUSALS[target];
    return savePmDraft(tx, {
      tenantId: ctx.tenantId,
      ticketId: id,
      personId: ctx.personId,
      draft: parsed.data,
      now: new Date(),
    });
  });
  if ('status' in outcome && 'body' in outcome) reply.code(outcome.status).send(outcome.body);
  else reply.send(outcome);
}

export function registerPmDraftRoutes(app: FastifyInstance, pool: Pool): void {
  app.put(
    '/api/v1/tickets/:id/pm-draft',
    contract({ body: pmDraftWriteSchema }),
    (request, reply) => putPmDraft(pool, request, reply),
  );
}
