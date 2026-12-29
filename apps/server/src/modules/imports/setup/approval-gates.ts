import type { FastifyInstance } from 'fastify';
import { canSettingsPeople } from '@uptimo/domain';
import { addApprovalGate } from '../../../kernel/index.js';
import { actorOf } from '../../plant/index.js';
import { pendingSetupPreview } from '../repo/setup.js';

/**
 * "Upload that replaces existing rows" (S87, ADR 0349): loading a checked file whose preview changes at least one row
 * already in the plant waits for another admin when that approval is on. A file of only new rows loads as before.
 */
export function registerUploadApprovalGate(app: FastifyInstance): void {
  addApprovalGate(app, {
    kind: 'replaceUpload',
    method: 'POST',
    url: '/api/v1/setup/batches/:id/apply',
    check: async (tx, request, auth) => {
      if (!canSettingsPeople(actorOf(auth))) return null;
      const id = (request.params as { id: string }).id;
      if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
      const batch = await pendingSetupPreview(tx, id);
      if (!batch || batch.change === 0) return null;
      const rows = batch.change === 1 ? '1 row changes' : `${batch.change} rows change`;
      return { subject: batch.fileName || batch.step, detail: rows };
    },
  });
}
