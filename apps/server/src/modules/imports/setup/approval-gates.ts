import type { FastifyInstance } from 'fastify';
import { canSettingsPeople } from '@uptimo/domain';
import { SETUP_LOGIN_ROLES, addedGatedRights } from '@uptimo/shared';
import { addApprovalGate } from '../../../kernel/index.js';
import { actorOf } from '../../plant/index.js';
import { accessRoleByKey, grantsOf } from '../../identity/index.js';
import { pendingSetupBatch, pendingSetupPreview } from '../repo/setup.js';
import { fold } from './step-kit.js';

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

const ROLE_BY_WORD = new Map(
  Object.entries(SETUP_LOGIN_ROLES).map(([word, role]) => [fold(word), role as string]),
);

type Db = Parameters<typeof accessRoleByKey>[0];

/** The usernames of a logins file's new rows whose level holds Analytics or Settings rights. */
async function gatedLogins(
  tx: Db,
  tenantId: string,
  rows: readonly { payload: unknown }[],
): Promise<string[]> {
  const gated: string[] = [];
  for (const { payload } of rows) {
    const row = payload as { state?: string; values?: Record<string, string> };
    const role = ROLE_BY_WORD.get(fold(row.values?.role));
    if (row.state !== 'new' || !role) continue;
    const own = await accessRoleByKey(tx, tenantId, role);
    const grants = grantsOf({ role, capabilities: own?.system ? own.capabilities : null });
    if (addedGatedRights([], grants).length) gated.push(row.values?.username ?? '');
  }
  return gated;
}

/**
 * "Give access" (S87, ADR 0349) for a logins file (ADR 0356): a file whose new logins hold Analytics or Settings
 * rights waits for another admin when that approval is on, as the same login made on the People page would.
 */
export function registerLoginsUploadGate(app: FastifyInstance): void {
  addApprovalGate(app, {
    kind: 'access',
    method: 'POST',
    url: '/api/v1/setup/batches/:id/apply',
    check: async (tx, request, auth) => {
      if (!auth.grants.includes('people.manage')) return null;
      const id = (request.params as { id: string }).id;
      if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
      const batch = await pendingSetupBatch(tx, id);
      if (!batch || batch.step !== 'logins') return null;
      const gated = await gatedLogins(tx, auth.tenantId, batch.rows);
      if (gated.length === 0) return null;
      const detail =
        gated.length === 1
          ? 'adds Analytics or Settings'
          : `${gated.length} logins add Analytics or Settings`;
      return { subject: gated.length === 1 ? gated[0]! : 'Logins file', detail };
    },
  });
}
