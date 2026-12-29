import type { SeverityMatrix } from '@uptimo/shared/config';
import type { SlaPoliciesUpdate } from '@uptimo/shared/sla';
import { correctionBody } from './screens/analytics/machine-values.js';
import { defineResource, http } from './data/index.js';

/**
 * The settings and machine-register writes. Kept apart from api.ts (which re-exports them) so that file stays under
 * the size cap; screens keep importing them from './api.js'.
 */
const settings = defineResource({ key: 'settings', path: '/api/v1/settings' });
const criticality = defineResource({
  key: 'machines',
  path: '/api/v1/machines/:id/criticality',
});
const production = defineResource({
  key: 'machines',
  path: '/api/v1/machines/:id/production-data',
});
const liveBoard = defineResource({ key: 'machines', path: '/api/v1/machines/:id/live-board' });

export const putSeverityMatrix = (value: SeverityMatrix): Promise<{ ok: boolean }> =>
  settings.update<{ ok: boolean }>('severity_matrix', { value });

export const putMachineCriticality = (
  machineId: string,
  c: 'A' | 'B' | 'C' | null,
): Promise<{ ok: boolean }> => criticality.update<{ ok: boolean }>(machineId, { criticality: c });

/** PUT `/machines/:id/production-data` (ticket 77a): switch one machine out of (or back into) production data. */
export const putMachineProduction = (
  machineId: string,
  excludedFromProduction: boolean,
  reason?: string,
): Promise<{ id: string; code: string; excludedFromProduction: boolean }> =>
  production.update(
    machineId,
    reason ? { excludedFromProduction, reason } : { excludedFromProduction },
  );

/** PUT `/machines/:id/live-board` (S85): hide one machine from the live board, or show it again. */
export const putMachineBoard = (
  machineId: string,
  hiddenFromBoard: boolean,
  reason?: string,
): Promise<{ id: string; code: string; hiddenFromBoard: boolean }> =>
  liveBoard.update(machineId, reason ? { hiddenFromBoard, reason } : { hiddenFromBoard });

/** PATCH `/machines/:id/moves/:moveId`: one cell move's corrected date; a refusal is an ApiError. */
export const correctMove = (
  machineId: string,
  moveId: string,
  effectiveFrom: string,
): Promise<unknown> =>
  http(`/api/v1/machines/${encodeURIComponent(machineId)}/moves/${encodeURIComponent(moveId)}`, {
    method: 'PATCH',
    body: JSON.stringify(correctionBody(effectiveFrom)),
  });

export const putSlaPolicies = (body: SlaPoliciesUpdate): Promise<{ ok: boolean }> =>
  settings.update<{ ok: boolean }>('sla-policies', body);

const rosterCopy = defineResource<{ created: number; skipped: number }>({
  key: 'roster',
  path: '/api/v1/roster/copy',
});

/** POST /roster/copy: repeat one day's roster over the next seven days; a refusal is an ApiError. */
export const copyRoster = (date: string): Promise<{ created: number; skipped: number }> =>
  rosterCopy.create({ date });
