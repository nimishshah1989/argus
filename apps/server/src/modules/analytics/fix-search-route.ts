import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import { fixSearchQuerySchema, type FixSearchReply } from '@uptimo/shared';
import { canAnalytics, canWork, searchFixes } from '@uptimo/domain';
import { contract, refuse, withTenant } from '../../kernel/index.js';
import { nameCodes, personNames, requireAuth } from '../identity/index.js';
import { actorOf, forbidden } from '../plant/index.js';
import { engineDataNow } from './engine-data-cache.js';

/**
 * `GET /api/v1/analytics/fix-search?q=<words>&machineId=<uuid>` (Bhaven's review row 86, ADR 0202): the Desk's Fix
 * Finder. Anyone who works tickets (`canWork`) or reads the figures (`canAnalytics`, so the plant head keeps the Fix
 * Finder the Breakdowns menu gave them) may ask; the reply is `searchFixes` over one load of the plant, with
 * person codes turned into names. A bad query answers 422 naming its field.
 * The plant's load is read once per change of its data (`engineDataNow`), not once per request.
 */
export function registerFixSearchRoute(app: FastifyInstance, pool: Pool): void {
  app.get(
    '/api/v1/analytics/fix-search',
    contract({ query: fixSearchQuerySchema }),
    async (request, reply) => {
      const ctx = await requireAuth(pool, request, reply);
      if (!ctx) return;
      const actor = actorOf(ctx);
      if (!canWork(actor) && !canAnalytics(actor)) return forbidden(reply);
      const parsed = fixSearchQuerySchema.safeParse(request.query);
      if (!parsed.success) {
        const field = String(parsed.error.issues[0]?.path[0] ?? 'q');
        const message =
          field === 'machineId' ? 'Choose a machine from the list' : 'Type a shorter problem';
        const { status, body } = refuse(422, 'validation', message, field);
        return reply.code(status).send(body);
      }
      const { q = '', machineId } = parsed.data;
      const { result, names } = await withTenant(pool, ctx.tenantId, async (tx) => ({
        result: searchFixes(await engineDataNow(tx, ctx.tenantId), {
          query: q,
          machineId: machineId ?? null,
        }),
        names: await personNames(tx, ctx.tenantId),
      }));
      reply.send(nameCodes(result, names) as FixSearchReply);
    },
  );
}
