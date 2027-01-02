import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import { canManageManuals } from '@uptimo/domain';
import { apiError, manualCardCheckBodySchema, type ManualCard } from '@uptimo/shared';
import { contract, fieldProblem, idOrNotFound, withTenant } from '../../../kernel/index.js';
import { requireAuth } from '../../identity/index.js';
import { actorOf, forbidden } from '../../plant/index.js';
import { readCard, saveCheck, type StoredCard } from '../repo/cards.js';
import { withCheck } from './cards.js';

/**
 * Repair card routes (ADR 0167): a manager reads a card whole and checks it, setting power state, role and hazard on
 * every step for the machines it holds on. Screens that show cards to fitters go through `visibleCard`, not here.
 */

const reply = (c: StoredCard): ManualCard => ({
  id: c.id,
  documentId: c.documentId,
  status: c.status,
  blocked: c.blocked,
  card: c.card,
  machineIds: c.machineIds,
  checkedAt: c.checkedAt,
});

/** Postgres's code for a foreign key failure: the card trigger raises it for a machine outside the tenant. */
const FOREIGN_KEY = '23503';

/** Migration 0087 caps a stored card at 64 KB of jsonb text. Indented JSON is never shorter than that text. */
const CARD_BYTES = 65_536;
function tooLong(card: unknown): boolean {
  return Buffer.byteLength(JSON.stringify(card, null, 1), 'utf8') > CARD_BYTES;
}

const REFUSALS = {
  missing: [404, 'not_found', 'Unknown card', 'id'],
  blocked: [409, 'conflict', 'This card is held back until its page is checked', 'id'],
  steps: [400, 'validation', 'Set power state, role and hazard on every step', 'steps'],
  size: [400, 'validation', 'The hazard notes make this card too long', 'steps'],
} as const;

export function registerCardRoutes(app: FastifyInstance, pool: Pool): void {
  app.get('/api/v1/manual-cards/:id', async (request, res) => {
    const ctx = await requireAuth(pool, request, res);
    if (!ctx) return;
    if (!canManageManuals(actorOf(ctx))) return forbidden(res);
    const { id } = request.params as { id: string };
    if (!idOrNotFound(res, id, 'card')) return;
    const card = await withTenant(pool, ctx.tenantId, (tx) => readCard(tx, ctx.tenantId, id));
    if (!card) return res.code(404).send(apiError('not_found', 'Unknown card', 'id'));
    return reply(card);
  });

  app.put(
    '/api/v1/manual-cards/:id/check',
    contract({ body: manualCardCheckBodySchema }),
    async (request, res) => {
      const ctx = await requireAuth(pool, request, res);
      if (!ctx) return;
      if (!canManageManuals(actorOf(ctx))) return forbidden(res);
      const { id } = request.params as { id: string };
      if (!idOrNotFound(res, id, 'card')) return;
      const body = manualCardCheckBodySchema.safeParse(request.body);
      if (!body.success) {
        const { status, body: problem } = fieldProblem(body.error);
        return res.code(status).send(problem);
      }
      try {
        const out = await withTenant(pool, ctx.tenantId, async (tx) => {
          const stored = await readCard(tx, ctx.tenantId, id);
          if (!stored) return 'missing' as const;
          if (stored.status === 'blocked') return 'blocked' as const;
          const card = withCheck(stored.card, body.data.steps);
          if (!card) return 'steps' as const;
          if (tooLong(card)) return 'size' as const;
          const machineIds = [...new Set(body.data.machineIds)];
          return (
            (await saveCheck(tx, ctx.tenantId, id, { card, machineIds, loginId: ctx.loginId })) ??
            ('blocked' as const)
          );
        });
        if (typeof out === 'string') {
          const [status, code, message, field] = REFUSALS[out];
          return res.code(status).send(apiError(code, message, field));
        }
        return reply(out);
      } catch (e) {
        if ((e as { code?: string }).code === FOREIGN_KEY)
          return res.code(400).send(apiError('validation', 'Unknown machine', 'machineIds'));
        throw e;
      }
    },
  );
}
