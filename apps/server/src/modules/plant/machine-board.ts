import type { FastifyInstance } from 'fastify';
import type { Pool, PoolClient } from 'pg';
import { machineBoardPatchSchema } from '@uptimo/shared';
import { canSettingsLists } from '@uptimo/domain';
import {
  addApprovalGate,
  contract,
  fieldProblem,
  idOrNotFound,
  refuse,
  withTenant,
} from '../../kernel/index.js';
import { requireAuth } from '../identity/index.js';
import { audit } from '../ops/index.js';
import { actorOf, forbidden } from './actor.js';
import { isOffBoard, selectOne, setOffBoard } from './repo/plant-settings.js';

const URL = '/api/v1/machines/:id/live-board';

/**
 * `PUT /machines/:id/live-board` (S85, ADR 0348): a head or admin hides one machine from the live board, or shows it
 * again, beside the segment and group switches the board already reads (`offBoardMachineIds`). Its breakdowns keep
 * counting everywhere else. A change leaves one audit line; asking for what the machine already is leaves none.
 */
export function registerMachineBoardRoute(app: FastifyInstance, pool: Pool): void {
  // Hiding a machine from the live board is the second half of approval switch 2 (S87, ADR 0349): it waits for the
  // plant head when that approval is on. Showing it again never waits.
  addApprovalGate(app, {
    kind: 'machineOut',
    method: 'PUT',
    url: URL,
    check: async (tx, request, auth) => {
      if (!canSettingsLists(actorOf(auth))) return null;
      const body = request.body as { hiddenFromBoard?: unknown } | null;
      if (body?.hiddenFromBoard !== true) return null;
      const machine = await selectOne(
        tx as PoolClient,
        'machine',
        (request.params as { id: string }).id,
      );
      if (!machine || isOffBoard(machine)) return null;
      return { subject: String(machine.code), detail: 'hidden from the live board' };
    },
  });
  app.put(URL, contract({ body: machineBoardPatchSchema }), async (request, reply) => {
    const ctx = await requireAuth(pool, request, reply);
    if (!ctx) return;
    if (!canSettingsLists(actorOf(ctx))) return forbidden(reply);
    const { id } = request.params as { id: string };
    if (!idOrNotFound(reply, id, 'machine')) return;
    const parsed = machineBoardPatchSchema.safeParse(request.body);
    if (!parsed.success) {
      const { status, body } = fieldProblem(parsed.error);
      return reply.code(status).send(body);
    }
    const { hiddenFromBoard, reason } = parsed.data;
    const outcome = await withTenant(pool, ctx.tenantId, async (tx) => {
      const machine = await selectOne(tx, 'machine', id);
      if (!machine) return refuse(404, 'not_found', 'Unknown machine', 'id');
      const before = isOffBoard(machine);
      if (before !== hiddenFromBoard) {
        await setOffBoard(tx, id, hiddenFromBoard);
        await audit.record(tx, {
          tenantId: ctx.tenantId,
          loginId: ctx.loginId,
          supportGrantId: ctx.supportGrantId,
          action: 'machine.live_board',
          entity: 'machine',
          entityId: id,
          before: { hiddenFromBoard: before },
          after: reason ? { hiddenFromBoard, reason } : { hiddenFromBoard },
        });
      }
      return { status: 200, body: { id, code: machine.code, hiddenFromBoard } };
    });
    reply.code(outcome.status).send(outcome.body);
  });
}
