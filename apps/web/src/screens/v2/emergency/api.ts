import {
  emergencyActiveSchema,
  emergencyDetailSchema,
  emergencyListSchema,
  emergencySettingsSchema,
  type EmergencyActive,
  type EmergencyChain,
  type EmergencyClose,
  type EmergencyDetail,
  type EmergencyList,
  type EmergencyRaise,
  type EmergencySettings,
} from '@uptimo/shared';
import { http } from '../../../data/index.js';

/** The emergency button's routes (ADR 0185, PR 1010). */
const P = '/api/v1/emergencies';
const SETTINGS = '/api/v1/settings/emergency';
const post = (path: string, body: unknown) =>
  http(path, { method: 'POST', body: JSON.stringify(body) });
const one = (id: string) => `${P}/${encodeURIComponent(id)}`;

export const ACTIVE_KEY = ['emergencies', 'active'] as const;
export const LOG_KEY = ['emergencies', 'log'] as const;
export const detailKey = (id: string) => ['emergencies', 'one', id] as const;
export const CHAIN_KEY = ['emergencies', 'chain'] as const;

/** The open emergencies every signed-in login watches for (polled; never cached by the browser). */
export const getActive = async (): Promise<EmergencyActive> =>
  emergencyActiveSchema.parse(await http(`${P}/active`));

export const getLog = async (): Promise<EmergencyList> => emergencyListSchema.parse(await http(P));

export const getEmergency = async (id: string): Promise<EmergencyDetail> =>
  emergencyDetailSchema.parse(await http(one(id)));

/** The press itself: a retry with the same `clientKey` returns the same emergency, never a second one. */
export const raiseEmergency = async (body: EmergencyRaise): Promise<EmergencyDetail> =>
  emergencyDetailSchema.parse(await post(P, body));

const act = async (id: string, verb: string, body: unknown = {}): Promise<EmergencyDetail> =>
  emergencyDetailSchema.parse(await post(`${one(id)}/${verb}`, body));

export const pickKind = (id: string, kind: string) => act(id, 'kind', { kind });
export const respondTo = (id: string) => act(id, 'respond');
export const markMistake = (id: string) => act(id, 'mistake');
export const closeEmergency = (id: string, body: EmergencyClose) => act(id, 'close', body);

export const getChain = async (): Promise<EmergencySettings> =>
  emergencySettingsSchema.parse(await http(SETTINGS));

export const saveChain = async (chain: EmergencyChain): Promise<EmergencySettings> =>
  emergencySettingsSchema.parse(
    await http(SETTINGS, { method: 'PUT', body: JSON.stringify(chain) }),
  );
