import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import { z } from 'zod';
import {
  canAnalytics,
  canMoney,
  canSettingsLists,
  COMPUTERS,
  type ReliabilityValue,
} from '@uptimo/domain';
import { insights } from '@uptimo/domain/insights';
import { calendarDay } from '@uptimo/shared';
import { fieldProblem, refuse, withTenant } from '../../kernel/index.js';
import { requireAuth } from '../identity/index.js';
import { audit } from '../ops/index.js';
import {
  actorOf,
  forbidden,
  insertIntervention,
  interventionTargetProblem,
  plantToday,
} from '../plant/index.js';
import { loadInsightInput } from './insights-load.js';
import { loadEngineData } from './load.js';
import { readProfile } from './profile.js';
import { byDataStamp } from './stamp-cache.js';

/**
 * The insight layer's two routes (docs/plan/insights.md).
 *
 * `GET /api/v1/analytics/insights?asOf=YYYY-MM-DD&from=YYYY-MM-DD`: the thirteen insights and their action-inbox
 * items for the plant date (today when not given). The analyses read from `from`, or every row (the 2022 to 2025
 * history and the live tickets) when it is not given; the live-only insights and inbox alerts keep recent windows. Auth as `/analytics/figures`: `requireAuth`, then `canAnalytics` or 403. Rupees
 * (`rupeesYear`, spare costs) are null for anyone but heads and admin (`canMoney`). Computed per request from one
 * load of the plant, as the Compare route is; serve from the kept run if a plant's load passes a second.
 *
 * `POST /api/v1/analytics/interventions`: record a change on a machine or a PM plan so insight 10 can judge it.
 * Maintenance head and admin (`canSettingsLists`, the same people who change machines and lists). Audited.
 */
const plantDate = calendarDay.optional();

const querySchema = z
  .object({ asOf: plantDate, from: plantDate })
  .strict()
  .refine((q) => !q.asOf || !q.from || q.from <= q.asOf, {
    message: 'Start on or before the as-of date',
    path: ['from'],
  });

const bodySchema = z
  .object({
    machineId: z.string().uuid().nullable().default(null),
    pmPlanId: z.string().uuid().nullable().default(null),
    changedOn: calendarDay,
    what: z.string().trim().min(1).max(300),
    control: z.array(z.string().uuid()).max(30).default([]),
  })
  .strict()
  .refine((body) => (body.machineId === null) !== (body.pmPlanId === null), {
    message: 'Choose a machine or a PM plan, not both',
    path: ['machineId'],
  });

const REFUSALS = {
  changedOn: 'The change date cannot be in the future',
  machineId: 'No such machine in this plant',
  pmPlanId: 'Choose a machine plan: a category plan has no one machine to judge',
  control: 'A comparison machine is not in this plant',
} as const;

/** Production hours per calendar day: the profile's hours a day × working days a year ÷ 365. */
const hoursPerDayOf = (profile: { prodHrsPerDay: number; workDaysPerYear: number }): number =>
  (profile.prodHrsPerDay * profile.workDaysPerYear) / 365;

function registerInsightsRead(app: FastifyInstance, pool: Pool): void {
  app.get('/api/v1/analytics/insights', async (request, reply) => {
    const ctx = await requireAuth(pool, request, reply);
    if (!ctx) return;
    const actor = actorOf(ctx);
    if (!canAnalytics(actor)) return forbidden(reply);
    const parsed = querySchema.safeParse(request.query);
    if (!parsed.success) {
      const field = String(parsed.error.issues[0]?.path[0] ?? 'asOf');
      const problem = refuse(422, 'validation', 'Use a date like 2026-11-14', field);
      return reply.code(problem.status).send(problem.body);
    }
    const money = canMoney(actor);
    const result = await withTenant(pool, ctx.tenantId, async (tx) => {
      const asOf = parsed.data.asOf ?? (await plantToday(tx, ctx.tenantId));
      const from = parsed.data.from ?? null;
      // Kept while the data holds; interventions are the one table read here that the data stamp does not cover.
      return byDataStamp(tx, ctx.tenantId, {
        kind: 'insights',
        key: `${asOf}|${from ?? ''}|${money ? 'money' : 'plain'}`,
        extraTables: ['intervention'],
        compute: async () => {
          const profile = await readProfile(tx, ctx.tenantId);
          const input = await loadInsightInput(tx, ctx.tenantId, {
            asOf,
            from,
            rupeesPerHour: money ? profile.mmThroughput : null,
          });
          const data = await loadEngineData(tx, ctx.tenantId);
          const fit = COMPUTERS.reliability!({ data, asOf, profile })
            .value as unknown as ReliabilityValue;
          return insights(input, { value: fit, hoursPerDay: hoursPerDayOf(profile) });
        },
      });
    });
    return reply.send(result);
  });
}

function registerInterventionWrite(app: FastifyInstance, pool: Pool): void {
  app.post('/api/v1/analytics/interventions', async (request, reply) => {
    const ctx = await requireAuth(pool, request, reply);
    if (!ctx) return;
    const actor = actorOf(ctx);
    if (!canSettingsLists(actor)) return forbidden(reply);
    const parsed = bodySchema.safeParse(request.body ?? {});
    if (!parsed.success) {
      const problem = fieldProblem(parsed.error);
      return reply.code(problem.status).send(problem.body);
    }
    const body = parsed.data;
    const row = await withTenant(pool, ctx.tenantId, async (tx) => {
      if (body.changedOn > (await plantToday(tx, ctx.tenantId))) return 'changedOn' as const;
      const unknown = await interventionTargetProblem(tx, body);
      if (unknown !== null) return unknown;
      const saved = await insertIntervention(tx, {
        tenantId: ctx.tenantId,
        ...body,
        decidedByPersonId: actor.personId,
      });
      await audit.record(tx, {
        tenantId: ctx.tenantId,
        loginId: ctx.loginId,
        supportGrantId: ctx.supportGrantId,
        action: 'intervention.create',
        entity: 'intervention',
        entityId: saved.id as string,
        before: null,
        after: body,
      });
      return saved;
    });
    if (typeof row === 'string') {
      const problem = refuse(422, 'validation', REFUSALS[row], row);
      return reply.code(problem.status).send(problem.body);
    }
    return reply.code(201).send(row);
  });
}

export function registerInsightRoutes(app: FastifyInstance, pool: Pool): void {
  registerInsightsRead(app, pool);
  registerInterventionWrite(app, pool);
}
