import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import { canAnalytics } from '@uptimo/domain';
import { yearsChoice } from '@uptimo/shared';
import { withTenant } from '../../kernel/index.js';
import { actorOf, plantToday } from '../plant/index.js';
import { keptVersion } from './served.js';

const FIGURES = '/api/v1/analytics/figures';
/** The header a `HEAD` of the figures answers with: the kept run's id, or `none` when nothing is kept yet. */
export const FIGURES_VERSION_HEADER = 'x-figures-version';

/**
 * `HEAD /api/v1/analytics/figures?years=` answers before the read itself: no body, just which kept run the `GET` would
 * serve for the plant's today and that span (one indexed row, not the run). An open screen asks every few seconds and
 * fetches the figures (megabytes on a plant with years of history) only when it moves. A caller who may not read the
 * figures, or asks for a year that cannot be read (a bad one or one after this year), gets the `GET`'s own refusal (the read runs and answers it).
 */
export function registerFiguresVersionHead(app: FastifyInstance, pool: Pool): void {
  app.addHook('preHandler', async (request, reply) => {
    if (request.method !== 'HEAD' || request.routeOptions.url !== FIGURES) return;
    const auth = request.auth;
    const { asOf, years } = request.query as { asOf?: string; years?: string };
    if (!auth || !canAnalytics(actorOf(auth)) || asOf !== undefined) return;
    const choice = years === undefined ? undefined : yearsChoice(years);
    if (choice === null) return;
    const version = await withTenant(pool, auth.tenantId, async (tx) => {
      const today = await plantToday(tx, auth.tenantId);
      // A span starting after this year: the GET refuses it, so it answers here too.
      if (choice && choice !== 'all' && choice.from > Number(today.slice(0, 4))) return undefined;
      return keptVersion(tx, {
        tenantId: auth.tenantId,
        asOf: today,
        ...(years !== undefined && { years }),
      });
    });
    if (version === undefined) return;
    return reply
      .header(FIGURES_VERSION_HEADER, version ?? 'none')
      .header('cache-control', 'no-store')
      .code(204)
      .send();
  });
}
