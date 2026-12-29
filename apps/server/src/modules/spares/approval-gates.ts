import type { FastifyInstance } from 'fastify';
import type { PoolClient } from 'pg';
import { canManageSpares } from '@uptimo/domain';
import { stockCheckSchema } from '@uptimo/shared';
import { addApprovalGate } from '../../kernel/index.js';
import { actorOf } from '../plant/index.js';
import { checkStockFile } from './stock-file.js';

/**
 * "Upload that replaces existing rows" (S87, ADR 0349) for the spares stock file: loading a file whose check changes
 * the stock of at least one spare already known waits for an admin when that approval is on. Only new spares loads
 * as before. The check is the load's own, read without writing.
 */
export function registerSparesApprovalGate(app: FastifyInstance): void {
  addApprovalGate(app, {
    kind: 'replaceUpload',
    method: 'POST',
    url: '/api/v1/spares/stock/batches/:id/load',
    check: async (tx, request, auth) => {
      if (!canManageSpares(actorOf(auth))) return null;
      const id = (request.params as { id: string }).id;
      const body = stockCheckSchema.safeParse(request.body);
      if (!/^[0-9a-f-]{36}$/i.test(id) || !body.success) return null;
      const checked = await checkStockFile(tx as PoolClient, id, body.data);
      if (!('ok' in checked)) return null;
      const changed = checked.ok.counts.changed;
      if (changed === 0) return null;
      const detail = changed === 1 ? '1 spare changes' : `${changed} spares change`;
      return { subject: 'Spares stock file', detail };
    },
  });
}
