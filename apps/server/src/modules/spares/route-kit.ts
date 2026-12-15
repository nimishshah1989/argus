import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Pool, PoolClient } from 'pg';
import type { z } from 'zod';
import { canMoney, type ActorContext } from '@uptimo/domain';
import { fieldProblem, idOrNotFound, withTenant, type AuthContext } from '../../kernel/index.js';
import { requireAuth } from '../identity/index.js';
import { actorOf, forbidden } from '../plant/index.js';
import type { Outcome } from './lines.js';

export const P = '/api/v1';

export interface Call {
  ctx: AuthContext;
  request: FastifyRequest;
  reply: FastifyReply;
  /** The `:id` of the path, already known to be a uuid when the route was made with `what`. */
  id: string;
  /** One transaction as this plant. */
  tx: <T>(work: (client: PoolClient) => Promise<T>) => Promise<T>;
}

type Allow = (actor: ActorContext) => boolean;

/**
 * A route handler that runs only for a signed-in login the rule allows. With `what`, the path's `:id` is checked
 * first: an id that is not a uuid names no row, so the answer is 404 whatever the body says.
 */
export function guarded(
  pool: Pool,
  allow: Allow,
  work: (call: Call) => Promise<void>,
  what?: string,
) {
  return async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
    const ctx = await requireAuth(pool, request, reply);
    if (!ctx) return;
    if (!allow(actorOf(ctx))) return forbidden(reply);
    const id = (request.params as { id?: string }).id ?? '';
    if (what && !idOrNotFound(reply, id, what)) return;
    await work({ ctx, request, reply, id, tx: (run) => withTenant(pool, ctx.tenantId, run) });
  };
}

/** A price is money: heads and admin see it, like every other rupee figure (DATA-MAP). */
export const priced = <T extends { unitCost: number | null }>(ctx: AuthContext, row: T): T =>
  canMoney(actorOf(ctx)) ? row : { ...row, unitCost: null };

export function send<T>(
  reply: FastifyReply,
  outcome: Outcome<T>,
  body: (value: T) => unknown,
): void {
  if ('refusal' in outcome) reply.code(outcome.refusal.status).send(outcome.refusal.body);
  else reply.send(body(outcome.ok));
}

/** The body or query as the schema reads it; null after a 422 that names the field. */
export function parsed<S extends z.ZodTypeAny>(
  reply: FastifyReply,
  schema: S,
  value: unknown,
): z.infer<S> | null {
  const result = schema.safeParse(value);
  if (result.success) return result.data as z.infer<S>;
  const refusal = fieldProblem(result.error);
  reply.code(refusal.status).send(refusal.body);
  return null;
}
