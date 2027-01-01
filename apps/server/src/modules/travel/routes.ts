import type { FastifyInstance, FastifyReply } from 'fastify';
import type { Pool, PoolClient } from 'pg';
import {
  travelMonthQuerySchema,
  travelRatesSchema,
  travelSendSchema,
  travelSignSchema,
  travelTripBodySchema,
  type TravelSend,
  type TravelSign,
} from '@uptimo/shared';
import { canLogTravel, canSeeTeamTravel, canSetTravelRates } from '@uptimo/domain';
import { editable, monthOfDay, signableStep, statusAfter, totalsOf } from '@uptimo/domain/travel';
import {
  contract,
  fieldProblem,
  idOrNotFound,
  NO_BODY,
  refuse,
  withTenant,
  type AppConfig,
  type AuthContext,
  type Refusal,
} from '../../kernel/index.js';
import { activePeople } from '../identity/index.js';
import { audit } from '../ops/index.js';
import { plantToday, upsertSetting } from '../plant/index.js';
import { claimById, claimOf, recentTrips, saveClaimState, tripsOf } from './repo.js';
import { removeTrip, saveTrip } from './trips.js';
import { routesOf } from '@uptimo/domain/travel';
import {
  claimView,
  personName,
  RATES_KEY,
  ratesOf,
  filersOf,
  readerOf,
  travelSteps,
  tripOut,
} from './service.js';
import { registerTravelFiles } from './files.js';
import { registerTravelRequests } from './requests.js';

/** Travel claims (ADR 0420): trips logged on the Desk, the rates, the month's claim and its signatures. */
const P = '/api/v1/travel';

import { caller, isTeam, LOCKED, NOT_TEAM, signedByFiler, whoFor, type Check } from './who.js';

async function answer(
  pool: Pool,
  ctx: AuthContext,
  reply: FastifyReply,
  work: (tx: PoolClient) => Promise<Refusal>,
): Promise<void> {
  const outcome = await withTenant(pool, ctx.tenantId, work);
  reply.code(outcome.status).send(outcome.body);
}

function parsed<T>(
  reply: FastifyReply,
  result:
    { success: true; data: T } | { success: false; error: Parameters<typeof fieldProblem>[0] },
): T | null {
  if (result.success) return result.data;
  const problem = fieldProblem(result.error);
  reply.code(problem.status).send(problem.body);
  return null;
}

async function monthOr(
  tx: PoolClient,
  tenantId: string,
  month: string | undefined,
): Promise<string> {
  return month ?? monthOfDay(await plantToday(tx, tenantId));
}

/** The claim page of one person's month. */
async function claimReply(tx: PoolClient, ctx: AuthContext, personId: string, month: string) {
  const claim = await claimOf(tx, personId, month);
  return claimView(tx, ctx, {
    claim,
    person: { id: personId, name: await personName(tx, ctx.tenantId, personId) },
    month,
    trips: claim ? await tripsOf(tx, claim.id) : [],
    steps: await travelSteps(tx, ctx.tenantId),
  });
}

async function send(tx: PoolClient, ctx: AuthContext, body: TravelSend): Promise<Refusal> {
  const { month, remark } = body;
  const who = await whoFor(tx, ctx, body.personId);
  if (!('personId' in who)) return who;
  const { personId } = who;
  const found = await claimOf(tx, personId, month);
  const claim = found ? await claimById(tx, found.id, true) : null;
  const trips = claim ? await tripsOf(tx, claim.id) : [];
  if (!claim || trips.length === 0)
    return refuse(422, 'validation', 'Add a trip to this month before sending it', 'month');
  // for someone else: only a month the caller logged trips in
  if (personId !== ctx.personId && !trips.some((t) => t.made_by_login_id === ctx.loginId))
    return NOT_TEAM;
  if (!editable(claim.status)) return LOCKED;
  await audit.record(tx, {
    tenantId: ctx.tenantId,
    loginId: ctx.loginId,
    supportGrantId: ctx.supportGrantId,
    // first send, or again after a refusal sent it back
    action: claim.signoffs.length > 0 ? 'travel.resend' : 'travel.send',
    entity: 'travel_claim',
    entityId: claim.id,
    before: { status: claim.status, signoffs: claim.signoffs },
    after: { status: 'waiting' },
  });
  const amountPaise = totalsOf(trips.map(tripOut)).amountPaise;
  const signoffs = await signedByFiler(tx, ctx, { personId, amountPaise });
  const steps = await travelSteps(tx, ctx.tenantId);
  await saveClaimState(tx, claim.id, {
    status: statusAfter(steps, { status: 'waiting', signoffs, amountPaise }),
    signoffs,
    sentAt: 'now',
    sentBy: ctx.loginId,
    remark: remark || null,
  });
  return { status: 200, body: await claimReply(tx, ctx, personId, month) };
}

async function signClaim(
  tx: PoolClient,
  ctx: AuthContext,
  id: string,
  { decision, note }: TravelSign,
): Promise<Refusal> {
  const claim = await claimById(tx, id, true);
  if (!claim) return refuse(404, 'not_found', 'Unknown claim', 'id');
  const steps = await travelSteps(tx, ctx.tenantId);
  const trips = await tripsOf(tx, id);
  const amountPaise = totalsOf(trips.map(tripOut)).amountPaise;
  const state = { status: claim.status, signoffs: claim.signoffs, amountPaise };
  const reader = readerOf(ctx, claim.person_id, filersOf(claim, trips));
  const step = signableStep(steps, state, reader);
  if (!step) return refuse(403, 'forbidden', 'This claim is not waiting for your signature');
  const signoffs = [
    ...claim.signoffs,
    {
      step: step.key,
      decision,
      by_login: ctx.loginId,
      at: new Date().toISOString(),
      note: note || null,
    },
  ];
  const status = statusAfter(steps, { ...state, signoffs });
  // a refusal gives the month back to the person: it is no longer sent (migration 0170's sent_at contract)
  await saveClaimState(tx, id, {
    status,
    signoffs,
    ...(status === 'refused' ? { sentAt: null } : {}),
  });
  await audit.record(tx, {
    tenantId: ctx.tenantId,
    loginId: ctx.loginId,
    supportGrantId: ctx.supportGrantId,
    action: `travel.${decision === 'approved' ? 'approve' : 'refuse'}`,
    entity: 'travel_claim',
    entityId: id,
    before: { status: claim.status },
    after: { status, step: step.key, note: note || null },
  });
  return { status: 200, body: await claimReply(tx, ctx, claim.person_id, claim.month) };
}

export function registerTravelRoutes(app: FastifyInstance, config: AppConfig): void {
  const { pool } = config;
  const anyone: Check = (ctx) => canLogTravel(ctx) || canSeeTeamTravel(ctx);
  // the Settings form reads the rates too, so a rates-only login can load what it may change
  const ratesReader: Check = (ctx) => anyone(ctx) || canSetTravelRates(ctx);

  app.get(`${P}/rates`, async (request, reply) => {
    const ctx = await caller(pool, request, reply, ratesReader);
    if (!ctx) return;
    await answer(pool, ctx, reply, async (tx) => ({
      status: 200,
      body: await ratesOf(tx, ctx.tenantId),
    }));
  });

  app.put(`${P}/rates`, contract({ body: travelRatesSchema }), async (request, reply) => {
    const ctx = await caller(pool, request, reply, canSetTravelRates);
    if (!ctx) return;
    const body = parsed(reply, travelRatesSchema.safeParse(request.body));
    if (!body) return;
    await answer(pool, ctx, reply, async (tx) => {
      const before = await ratesOf(tx, ctx.tenantId);
      await upsertSetting(tx, ctx.tenantId, RATES_KEY, body);
      await audit.record(tx, {
        tenantId: ctx.tenantId,
        loginId: ctx.loginId,
        supportGrantId: ctx.supportGrantId,
        action: 'travel.rates',
        entity: 'setting',
        entityId: null,
        before,
        after: body,
      });
      return { status: 200, body };
    });
  });

  registerMineRoute(app, pool);
  registerTripRoutes(app, pool);
  registerClaimRoutes(app, pool, anyone);
  registerTravelFiles(app, config, { caller, monthOr });
  registerTravelRequests(app, config);
}

/** A person's month: the caller's own, or someone's a supervisor logs for (`?person=`). */
function registerMineRoute(app: FastifyInstance, pool: Pool): void {
  app.get(`${P}/mine`, contract({ query: travelMonthQuerySchema }), async (request, reply) => {
    const ctx = await caller(pool, request, reply, canLogTravel);
    if (!ctx) return;
    const query = parsed(reply, travelMonthQuerySchema.safeParse(request.query));
    if (!query) return;
    await answer(pool, ctx, reply, async (tx) => {
      const who = await whoFor(tx, ctx, query.person);
      if (!('personId' in who)) return who;
      const { personId } = who;
      const month = await monthOr(tx, ctx.tenantId, query.month);
      const recent = (await recentTrips(tx, personId)).map(tripOut);
      return {
        status: 200,
        body: {
          claim: await claimReply(tx, ctx, personId, month),
          rates: await ratesOf(tx, ctx.tenantId),
          routes: routesOf(recent),
          people: isTeam(ctx)
            ? (await activePeople(tx, ctx.tenantId)).map((p) => ({ id: p.id, name: p.name }))
            : [],
        },
      };
    });
  });
}

/** Log, change and remove one's own trips; send the month. */
function registerTripRoutes(app: FastifyInstance, pool: Pool): void {
  app.post(`${P}/trips`, contract({ body: travelTripBodySchema }), async (request, reply) => {
    const ctx = await caller(pool, request, reply, canLogTravel);
    if (!ctx) return;
    const body = parsed(reply, travelTripBodySchema.safeParse(request.body));
    if (!body) return;
    await answer(pool, ctx, reply, (tx) => saveTrip(tx, ctx, body, null));
  });

  app.put(`${P}/trips/:id`, contract({ body: travelTripBodySchema }), async (request, reply) => {
    const ctx = await caller(pool, request, reply, canLogTravel);
    if (!ctx) return;
    const { id } = request.params as { id: string };
    if (!idOrNotFound(reply, id, 'trip')) return;
    const body = parsed(reply, travelTripBodySchema.safeParse(request.body));
    if (!body) return;
    await answer(pool, ctx, reply, (tx) => saveTrip(tx, ctx, body, id));
  });

  app.delete(`${P}/trips/:id`, NO_BODY, async (request, reply) => {
    const ctx = await caller(pool, request, reply, canLogTravel);
    if (!ctx) return;
    const { id } = request.params as { id: string };
    if (!idOrNotFound(reply, id, 'trip')) return;
    await answer(pool, ctx, reply, (tx) => removeTrip(tx, ctx, id));
  });

  app.post(`${P}/send`, contract({ body: travelSendSchema }), async (request, reply) => {
    const ctx = await caller(pool, request, reply, canLogTravel);
    if (!ctx) return;
    const body = parsed(reply, travelSendSchema.safeParse(request.body));
    if (!body) return;
    await answer(pool, ctx, reply, (tx) => send(tx, ctx, body));
  });
}

/** One claim, and its signature. */
function registerClaimRoutes(app: FastifyInstance, pool: Pool, anyone: Check): void {
  app.get(`${P}/claims/:id`, async (request, reply) => {
    const ctx = await caller(pool, request, reply, anyone);
    if (!ctx) return;
    const { id } = request.params as { id: string };
    if (!idOrNotFound(reply, id, 'claim')) return;
    await answer(pool, ctx, reply, async (tx) => {
      const claim = await claimById(tx, id);
      if (!claim || (!isTeam(ctx) && claim.person_id !== ctx.personId))
        return refuse(404, 'not_found', 'Unknown claim', 'id');
      return { status: 200, body: await claimReply(tx, ctx, claim.person_id, claim.month) };
    });
  });

  app.post(`${P}/claims/:id/sign`, contract({ body: travelSignSchema }), async (request, reply) => {
    const ctx = await caller(pool, request, reply, canSeeTeamTravel);
    if (!ctx) return;
    const { id } = request.params as { id: string };
    if (!idOrNotFound(reply, id, 'claim')) return;
    const body = parsed(reply, travelSignSchema.safeParse(request.body));
    if (!body) return;
    await answer(pool, ctx, reply, (tx) => signClaim(tx, ctx, id, body));
  });
}
