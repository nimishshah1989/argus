import type { FastifyReply } from 'fastify';
import type { z } from 'zod';
import type { ActorContext } from '@uptimo/domain';
import { fieldProblem, type AuthContext, type Refusal } from '../../kernel/index.js';
import { actorOf } from '../plant/index.js';

/** The signed-in login as the PM permissions read it: the role, and the login's cell for a supervisor. */
export const pmActor = (ctx: AuthContext): ActorContext => ({ ...actorOf(ctx), cell: ctx.cell });

export const send = (reply: FastifyReply, refusal: Refusal): void => {
  reply.code(refusal.status).send(refusal.body);
};

/** The request's query or body as its schema reads it, or null once the refusal has been sent. */
export function parsed<S extends z.ZodTypeAny>(
  schema: S,
  value: unknown,
  reply: FastifyReply,
): z.infer<S> | null {
  const result = schema.safeParse(value ?? {});
  if (result.success) return result.data as z.infer<S>;
  send(reply, fieldProblem(result.error));
  return null;
}
