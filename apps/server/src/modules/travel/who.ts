import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Pool, PoolClient } from 'pg';
import { apiError } from '@uptimo/shared';
import { canSeeTeamTravel, type Role } from '@uptimo/domain';
import { sign, whyNotSign } from '@uptimo/domain/approvals';
import { claimSize, type Signoff } from '@uptimo/domain/travel';
import { refuse, type AuthContext, type Refusal } from '../../kernel/index.js';
import { activePerson, requireAuth } from '../identity/index.js';
import { travelSteps } from './service.js';

/** Who may do what on travel (ADR 0420): the caller check, the refusals, and whose month a request is for. */
export type Check = (ctx: { role: Role; grants: readonly string[] }) => boolean;

/**
 * The caller, when signed in with the right; 403 before any body or id is looked at. A shared login (a floor phone or
 * board) has no travel at all: Change person asks for no PIN, so it cannot say whose trip it is. A supervisor logs for
 * those people with "For:" instead.
 */
export async function caller(
  pool: Pool,
  request: FastifyRequest,
  reply: FastifyReply,
  check: Check,
): Promise<AuthContext | null> {
  const ctx = await requireAuth(pool, request, reply);
  if (!ctx) return null;
  if (ctx.shared || !check({ role: ctx.role as Role, grants: ctx.grants })) {
    reply.code(403).send(apiError('forbidden', 'Not allowed'));
    return null;
  }
  return ctx;
}

export const NOT_YOURS = refuse(404, 'not_found', 'Unknown trip', 'id');
export const NOT_TEAM = refuse(
  403,
  'forbidden',
  "Only a supervisor or head logs someone else's trips",
);
export const NO_SUCH_PERSON = refuse(422, 'validation', 'Unknown person', 'personId');

export const isTeam = (ctx: AuthContext): boolean =>
  canSeeTeamTravel({ role: ctx.role as Role, grants: ctx.grants });

/** Whose month this is: the caller's own, or the person named in "For:" when the caller holds the team right. */
export async function whoFor(
  tx: PoolClient,
  ctx: AuthContext,
  personId: string | undefined,
): Promise<{ personId: string } | Refusal> {
  if (!personId || personId === ctx.personId)
    return ctx.personId ? { personId: ctx.personId } : NO_PERSON;
  if (!isTeam(ctx)) return NOT_TEAM;
  // only someone still on the roll: no new trips or sends for a person who has left
  return (await activePerson(tx, ctx.tenantId, personId)) ? { personId } : NO_SUCH_PERSON;
}
export const NO_PERSON = refuse(
  422,
  'validation',
  'This login is not a person, so it cannot log trips. Sign in with your own login.',
);
export const LOCKED = refuse(
  409,
  'conflict',
  'This month is sent for approval or approved, so its trips cannot change.',
);
export const FUTURE = refuse(422, 'validation', 'A trip cannot be in the future', 'date');
export const NO_RATE = refuse(
  422,
  'validation',
  'The company has not set a rate per km for this vehicle yet. Ask your plant head to set it.',
  'vehicle',
);

/**
 * A supervisor who sends a worker's month has checked it: the first step is signed in their name when their role may
 * sign it, as for leave (ADR 0431). Sending one's own month signs nothing; later steps still need someone else.
 */
export async function signedByFiler(
  tx: PoolClient,
  ctx: AuthContext,
  claim: { personId: string; amountPaise: number },
): Promise<Signoff[]> {
  if (claim.personId === ctx.personId) return [];
  const check = {
    steps: await travelSteps(tx, ctx.tenantId),
    signoffs: [],
    size: claimSize(claim.amountPaise),
    role: ctx.role as Role,
    loginId: ctx.loginId,
    isOwner: false,
    shared: ctx.shared,
  };
  if (whyNotSign(check) !== null) return [];
  return sign(check, { decision: 'approved', at: new Date().toISOString() });
}
