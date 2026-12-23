import { PM_SETUP_FULL, type PmSetupPut, type PmSetupReply } from '@uptimo/shared/pm-setup';
import type { MachinePmTypesReply, PmTypeReply } from '@uptimo/shared/pm-types';
import { http } from '../../../data/index.js';

/** The company's PM types and one machine's PMs (ADR 0278). */
const TYPES = '/api/v1/settings/pm-types';
const SETUP = '/api/v1/pm/setup';
const machinePath = (machineId: string) => `/api/v1/machines/${machineId}/pm-types`;
const json = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
});

/** Under one key, so a change to the list also refreshes what each machine shows. */
export const TYPES_KEY = ['pm-types'] as const;
export const machineTypesKey = (machineId: string) => ['pm-types', 'machine', machineId] as const;

/** Under the types' key, so any change to a type or a machine's PMs refreshes the setup too. */
export const setupKey = (category: string | null) => ['pm-types', 'setup', category] as const;
export const getPmSetup = (category: string | null): Promise<PmSetupReply> =>
  http(`${SETUP}${category === null ? '' : `?category=${encodeURIComponent(category)}`}`);
export const savePmSetup = (
  typeId: string | null,
  machines: PmSetupPut['machines'],
): Promise<unknown> => http(`${SETUP}/${typeId ?? PM_SETUP_FULL}`, json('PUT', { machines }));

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

/** The full PM is a plan: a machine's own, or the one its kind shares. */
export const savePlan = (planId: string | null, body: unknown): Promise<unknown> =>
  http(`/api/v1/settings/pm-plans/${planId}`, json('PUT', body));
