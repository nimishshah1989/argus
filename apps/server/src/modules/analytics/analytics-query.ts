import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Pool } from 'pg';
import type { z } from 'zod';
import { canAnalytics } from '@uptimo/domain';
import { fieldProblem, type AuthContext } from '../../kernel/index.js';
import { requireAuth } from '../identity/index.js';
import { actorOf, forbidden } from '../plant/index.js';

/**
 * The start every analytics page read shares: a signed-in login that reads the figures (`canAnalytics`, else 403)
 * and a query the schema accepts (else its field problem). Null once the reply has been sent.
 */
export async function analyticsQuery<S extends z.ZodType>(
  pool: Pool,
  request: FastifyRequest,
  reply: FastifyReply,
  schema: S,
): Promise<{ ctx: AuthContext; query: z.infer<S> } | null> {
  const ctx = await requireAuth(pool, request, reply);
  if (!ctx) return null;
  if (!canAnalytics(actorOf(ctx))) {
    forbidden(reply);
    return null;
  }
  const parsed = schema.safeParse(request.query);
  if (!parsed.success) {
    const { status, body } = fieldProblem(parsed.error);
    reply.code(status).send(body);
    return null;
  }
  return { ctx, query: parsed.data };
}
