import type {
  CapacityReply,
  MachineModel,
  MachineModelBody,
  MachineModelPage,
  ReadSheetReply,
} from '@uptimo/shared/machine-specs';
import { http } from '../../../data/index.js';

/** Capacity by size and one model's specs (ADR 0280). */
export const CAPACITY_PATH = '/analytics/capacity';
export const modelPath = (key: string): string =>
  `${CAPACITY_PATH}/models/${encodeURIComponent(key)}`;

const model = (key: string) => `/api/v1/machine-models/${encodeURIComponent(key)}`;

export const capacityKey = (months: number) => ['capacity', months] as const;
export const modelKeyOf = (key: string) => ['machine-model', key] as const;

export const getCapacity = (months: number): Promise<CapacityReply> =>
  http(`/api/v1/capacity?months=${months}`);

export const getModel = (key: string): Promise<MachineModelPage> => http(model(key));

export const saveModel = (key: string, body: MachineModelBody): Promise<MachineModel> =>
  http(model(key), {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

export const removeModel = (key: string): Promise<{ ok: true }> =>
  http(model(key), { method: 'DELETE' });

export const readSheet = (
  key: string,
  machineId: string,
  fileId: string,
): Promise<ReadSheetReply> =>
  http(`${model(key)}/read`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ machineId, fileId }),
  });
