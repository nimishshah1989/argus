import type { MachineReply } from '@uptimo/shared/plant-settings';
import type {
  ModelLookupReply,
  PhotoReadingReply,
  PlateReadingReply,
} from '@uptimo/shared/machine-plate';
import { http } from '../../../data/index.js';

/** Add a machine from photos (ADR 0380): the reading routes, and the machine routes the approved values go to. */
const machine = (id: string) => `/api/v1/machines/${encodeURIComponent(id)}`;
const json = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
});

export const readingKey = ['machine-photos', 'reading'] as const;
export const plateKey = (machineId: string, fileId: string) =>
  ['machine-photos', 'plate', machineId, fileId] as const;
export const lookupKey = (machineId: string) => ['machine-photos', 'lookup', machineId] as const;

export const getReading = (): Promise<PhotoReadingReply> => http('/api/v1/machine-photos/reading');

export const askPlate = (machineId: string, fileId: string): Promise<PlateReadingReply> =>
  http(`${machine(machineId)}/plate-reading`, json('POST', { fileId }));

export const getPlate = (machineId: string, fileId: string): Promise<PlateReadingReply> =>
  http(`${machine(machineId)}/plate-reading/${encodeURIComponent(fileId)}`);

export const askLookup = (machineId: string): Promise<ModelLookupReply> =>
  http(`${machine(machineId)}/model-lookup`, { method: 'POST' });

export const getLookup = (machineId: string): Promise<ModelLookupReply> =>
  http(`${machine(machineId)}/model-lookup`);

/** A new machine: its kind (the register it sits in), code and type, as Add machine sends them. */
export const createMachine = (body: {
  segmentId: string;
  code: string;
  category?: string;
}): Promise<MachineReply> => http('/api/v1/machines', json('POST', body));

/** The ticked plate values, on the machine's own columns. */
export const patchMachine = (
  id: string,
  patch: Record<string, string | number>,
): Promise<MachineReply> => http(machine(id), json('PUT', patch));

/** One machine, from the plant's machine list (a plant's lists are short and never paged). */
export const findMachine = async (id: string): Promise<MachineReply | null> =>
  (await http<{ items: MachineReply[] }>('/api/v1/machines')).items.find((m) => m.id === id) ??
  null;
