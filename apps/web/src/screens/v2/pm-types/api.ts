import type { MachinePmTypesReply, PmTypeReply } from '@uptimo/shared/pm-types';
import { http } from '../../../data/index.js';

/** The company's PM types and one machine's PMs (ADR 0278). */
const TYPES = '/api/v1/settings/pm-types';
const machinePath = (machineId: string) => `/api/v1/machines/${machineId}/pm-types`;
const json = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
});

/** Under one key, so a change to the list also refreshes what each machine shows. */
export const TYPES_KEY = ['pm-types'] as const;
export const machineTypesKey = (machineId: string) => ['pm-types', 'machine', machineId] as const;

export const listPmTypes = (): Promise<{ items: PmTypeReply[] }> => http(TYPES);
export const savePmType = (id: string | null, body: unknown): Promise<PmTypeReply> =>
  id === null ? http(TYPES, json('POST', body)) : http(`${TYPES}/${id}`, json('PUT', body));

export const listMachineTypes = (machineId: string): Promise<MachinePmTypesReply> =>
  http(machinePath(machineId));
export const saveMachineType = (
  machineId: string,
  typeId: string | null,
  body: unknown,
): Promise<MachinePmTypesReply> =>
  typeId === null
    ? http(machinePath(machineId), json('POST', body))
    : http(`${machinePath(machineId)}/${typeId}`, json('PUT', body));

/** The full PM keeps its time on the machine's own plan, beside its frequency. */
export const saveFullMinutes = (planId: string | null, body: unknown): Promise<unknown> =>
  http(`/api/v1/settings/pm-plans/${planId}`, json('PUT', body));
