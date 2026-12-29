import type { FastifyInstance } from 'fastify';
import type { Pool, PoolClient } from 'pg';
import { focusPeriodSchema, type DeskActionsReply } from '@uptimo/shared';
import { COMPUTERS, canActionsBoard } from '@uptimo/domain';
import { withTenant } from '../../kernel/index.js';
import { nameCodes, personNames, requireAuth } from '../identity/index.js';
import { actorOf, forbidden, plantToday } from '../plant/index.js';
import { readFocusNotes } from './focus-notes.js';
import type { NudgeBoardOf } from './nudges.js';
import { byDataStamp } from './stamp-cache.js';

/**
 * `GET /api/v1/desk/actions` (ADR 0350): the Desk's Actions board, for the Actions right or Analytics. It reads the
 * same board the Action Center reads (good news left out: it asks nothing of anyone) and works out Team Focus from
 * the same loaded plant, kept while the plant's data stamp holds. The figure's value has no money (its cost tile is
 * its own key), and names go in on the way out, as every figures read does (ADR 0059).
 */
async function deskActions(
  tx: PoolClient,
  tenantId: string,
  boardOf: NudgeBoardOf,
): Promise<DeskActionsReply> {
  const asOf = await plantToday(tx, tenantId);
  const state = await boardOf(tx, tenantId, asOf);
  const focus = await byDataStamp(tx, tenantId, {
    kind: 'desk-actions-focus',
    key: asOf,
    compute: async () => COMPUTERS['team-focus']!({ ...state, asOf }).value ?? null,
  });
  const period = focusPeriodSchema.safeParse(
    typeof focus === 'object' && focus !== null ? (focus as { period?: unknown }).period : null,
  );
  const notes = period.success ? await readFocusNotes(tx, period.data) : null;
  const board = { ...state.board, nudges: state.board.nudges.filter((n) => n.sev !== 'info') };
  return nameCodes({ asOf, board, focus, notes }, await personNames(tx, tenantId));
}

export function registerDeskActionRoutes(
  app: FastifyInstance,
  pool: Pool,
  boardOf: NudgeBoardOf,
): void {
  app.get('/api/v1/desk/actions', async (request, reply) => {
    const ctx = await requireAuth(pool, request, reply);
    if (!ctx) return;
    if (!canActionsBoard(actorOf(ctx))) return forbidden(reply);
    reply.send(
      await withTenant(pool, ctx.tenantId, (tx) => deskActions(tx, ctx.tenantId, boardOf)),
    );
  });
}
