import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import { z } from 'zod';
import { canAnalytics } from '@uptimo/domain';
import { dayBounds, monthDates, workFlowMonth } from '@uptimo/domain/workflow';
import { calendarDay } from '@uptimo/shared';
import { contract, fieldProblem, withTenant } from '../../kernel/index.js';
import { requireAuth, tenantInfo } from '../identity/index.js';
import { actorOf, forbidden, plantToday } from '../plant/index.js';
import { loadFlowInput } from './work-flow-load.js';

/**
 * `GET /api/v1/analytics/work-flow?month=YYYY-MM&day=YYYY-MM-DD` (ADR 0110): the Work Flow page for one plant month
 * (this month when not given), and one day of it opened person by person when `day` is given. Auth as
 * `/analytics/insights`: `requireAuth`, then `canAnalytics` or 403, so a supervisor and above read it and an
 * operator, a technician and the board login do not. Computed per request from the month's rows.
 */
const querySchema = z
  .object({
    month: z
      .string()
      .regex(/^2\d{3}-(0[1-9]|1[0-2])$/, 'Use a month like 2026-12')
      .optional(),
    day: calendarDay.optional(),
  })
  .strict()
  .refine((q) => !q.day || q.day.startsWith('2'), {
    message: 'Choose a day from 2000 on',
    path: ['day'],
  })
  .refine((q) => !q.day || !q.month || q.day.startsWith(q.month), {
    message: 'Choose a day in the month',
    path: ['day'],
  });

export function registerWorkFlowRoutes(app: FastifyInstance, pool: Pool): void {
  app.get(
    '/api/v1/analytics/work-flow',
    contract({ query: querySchema }),
    async (request, reply) => {
      const ctx = await requireAuth(pool, request, reply);
      if (!ctx) return;
      if (!canAnalytics(actorOf(ctx))) return forbidden(reply);
      const parsed = querySchema.safeParse(request.query);
      if (!parsed.success) {
        const { status, body } = fieldProblem(parsed.error);
        return reply.code(status).send(body);
      }
      const { day } = parsed.data;
      const body = await withTenant(pool, ctx.tenantId, async (tx) => {
        const month =
          parsed.data.month ?? day?.slice(0, 7) ?? (await plantToday(tx, ctx.tenantId)).slice(0, 7);
        const { time_zone: timeZone } = await tenantInfo(tx, ctx.tenantId);
        const dates = monthDates(month);
        const now = (await tx.query('SELECT now() AS at')).rows[0].at as Date;
        const { input, months } = await loadFlowInput(tx, ctx.tenantId, {
          from: new Date(dayBounds(dates[0]!, timeZone).start),
          to: new Date(dayBounds(dates.at(-1)!, timeZone).end),
          now,
        });
        const flow = workFlowMonth(input, month, day ?? null);
        return {
          ...flow,
          months: [...new Set([...months, month])].sort(),
          readAt: now.toISOString(),
        };
      });
      reply.send(body);
    },
  );
}
