import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import { fixSearchQuerySchema, type FixSearchReply } from '@uptimo/shared';
import { canAnalytics, canWork, searchFixes } from '@uptimo/domain';
import { refuse, withTenant } from '../../kernel/index.js';
import { nameCodes, personNames, requireAuth } from '../identity/index.js';
import { actorOf, forbidden } from '../plant/index.js';
import { loadEngineData } from './load.js';

/**
 * `GET /api/v1/analytics/fix-search?q=<words>&machineId=<uuid>` (Bhaven's review row 86, ADR 0202): the Desk's Fix
 * Finder. Anyone who works tickets (`canWork`) or reads the figures (`canAnalytics`, so the plant head keeps the Fix
 * Finder the Breakdowns menu gave them) may ask; the reply is `searchFixes` over one load of the plant, with
 * person codes turned into names. A bad query answers 422 naming its field.
 * shortcut: one whole-plant load per request, like Compare; serve from the kept run if a plant's load passes a second.
 */
export function registerFixSearchRoute(app: FastifyInstance, pool: Pool): void {
  app.get('/api/v1/analytics/fix-search', async (request, reply) => {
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
      result: searchFixes(await loadEngineData(tx, ctx.tenantId), {
        query: q,
        machineId: machineId ?? null,
      }),
      names: await personNames(tx, ctx.tenantId),
    }));
    reply.send(nameCodes(result, names) as FixSearchReply);
  });
}
