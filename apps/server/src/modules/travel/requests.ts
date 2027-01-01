import type { FastifyInstance } from 'fastify';
import type { PoolClient } from 'pg';
import type { TravelRequestRow, TravelRequests } from '@uptimo/shared';
import { canLogTravel, canSeeTeamTravel, type Role } from '@uptimo/domain';
import { signableStep, waitingStep, type ApprovalStep } from '@uptimo/domain/travel';
import { withTenant, type AppConfig, type AuthContext } from '../../kernel/index.js';
import { peopleByIds } from '../identity/index.js';
import { claimsOfPerson, claimsWaiting, type TeamRow } from './repo.js';
import { kmOf, readerOf, signoffViews, travelSteps } from './service.js';
import { caller } from './who.js';

/** The reader's view of one claim row, as the team list and "My requests" both show it. */
export function rowState(
  ctx: AuthContext,
  steps: readonly ApprovalStep[],
  c: TeamRow,
): {
  amountPaise: number;
  waitingFor: string | null;
  waitingRoles: string[] | null;
  canSign: boolean;
} {
  const amountPaise = Number(c.amount_paise);
  const state = { status: c.status, signoffs: c.signoffs, amountPaise };
  const reader = readerOf(ctx, c.person_id, [c.sent_by_login_id, ...c.makers]);
  const waiting = waitingStep(steps, state);
  return {
    amountPaise,
    waitingFor: waiting?.label ?? null,
    waitingRoles: waiting ? [...waiting.roles] : null,
    canSign: signableStep(steps, state, reader) !== null,
  };
}

async function rowsOf(
  tx: PoolClient,
  ctx: AuthContext,
  claims: readonly TeamRow[],
  steps: ApprovalStep[],
): Promise<TravelRequestRow[]> {
  const people = await peopleByIds(tx, ctx.tenantId, [...new Set(claims.map((c) => c.person_id))]);
  const names = new Map(people.map((p) => [p.id, p.name]));
  const labels = new Map(steps.map((s) => [s.key, s.label]));
  return Promise.all(
    claims.map(async (c) => ({
      personId: c.person_id,
      name: names.get(c.person_id) ?? '—',
      claimId: c.id,
      month: c.month,
      status: c.status,
      sentAt: c.sent_at ? c.sent_at.toISOString() : null,
      trips: c.trips,
      km: kmOf(c.km),
      ...rowState(ctx, steps, c),
      signoffs: await signoffViews(tx, c.signoffs, labels),
      remark: c.remark,
      sortAt: (c.sent_at ?? c.updated_at).toISOString(),
    })),
  );
}

/**
 * The caller's claims and the claims waiting for their signature, as rows of "My requests" (leave, travel and
 * expenses in one list, Nimish 1 Jan 2027). A shared login is refused by `caller`.
 */
export function registerTravelRequests(app: FastifyInstance, config: AppConfig): void {
  const { pool } = config;
  app.get('/api/v1/travel/requests', async (request, reply) => {
    const ctx = await caller(pool, request, reply, (c) => canLogTravel(c) || canSeeTeamTravel(c));
    if (!ctx) return;
    const who = { role: ctx.role as Role, grants: ctx.grants };
    const body: TravelRequests = await withTenant(pool, ctx.tenantId, async (tx) => {
      const steps = await travelSteps(tx, ctx.tenantId);
      const own = ctx.personId && canLogTravel(who) ? await claimsOfPerson(tx, ctx.personId) : [];
      const team = canSeeTeamTravel(who);
      const waiting = team ? await claimsWaiting(tx) : [];
      const toSign = waiting.filter((c) => rowState(ctx, steps, c).canSign);
      return {
        canLog: ctx.personId !== null && canLogTravel(who),
        canLogForOthers: team,
        mine: await rowsOf(tx, ctx, own, steps),
        toSign: await rowsOf(tx, ctx, toSign, steps),
      };
    });
    reply.send(body);
  });
}
