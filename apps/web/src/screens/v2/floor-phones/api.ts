import {
  floorLinkCodeSchema,
  floorLiveSchema,
  floorPairReplySchema,
  floorPersonLogSchema,
  floorRulesReplySchema,
  floorRulesSchema,
  floorScreenCodesSchema,
  type FloorRules,
} from '@uptimo/shared';
import { ApiError, downloadFile, http, httpWithoutSession } from '../../../data/index.js';
import { exportPath } from './model.js';

/** The Floor phones routes (ADR 0340, PR 1209). */
const P = '/api/v1/floor';
const json = (method: string, body?: unknown): RequestInit => ({
  method,
  ...(body === undefined ? {} : { body: JSON.stringify(body) }),
});
const one = (id: string) => encodeURIComponent(id);

export const LIVE_KEY = ['floor-phones', 'live'] as const;
export const personKey = (id: string, day: string | undefined) =>
  ['floor-phones', 'person', id, day ?? ''] as const;
export const RULES_KEY = ['floor-phones', 'rules'] as const;

export const getLive = async () => floorLiveSchema.parse(await http(`${P}/live`));

export const getPerson = async (id: string, day?: string) =>
  floorPersonLogSchema.parse(await http(`${P}/people/${one(id)}${day ? `?day=${day}` : ''}`));

export const addNote = (personId: string, body: { aboutId: string | null; text: string }) =>
  http(`${P}/people/${one(personId)}/notes`, json('POST', body));

export const makeLinkCode = async (personId: string) =>
  floorLinkCodeSchema.parse(await http(`${P}/people/${one(personId)}/link`, json('POST')));

export const unlinkPhone = (phoneId: string) => http(`${P}/phones/${one(phoneId)}`, json('DELETE'));

export interface RulesReply {
  rules: FloorRules;
  key: { version: number; madeAt: string };
  screens: { id: string; label: string; linkedAt: string | null; lastSeenAt: string | null }[];
}

const rulesOf = (raw: unknown): RulesReply => {
  const reply = floorRulesReplySchema.parse(raw);
  return { ...reply, rules: floorRulesSchema.parse(reply.rules) };
};

export const getRules = async () => rulesOf(await http(`${P}/rules`));
export const saveRules = async (rules: FloorRules) =>
  rulesOf(await http(`${P}/rules`, json('PUT', rules)));
export const newKey = async () => rulesOf(await http(`${P}/rules/key`, json('POST')));

export const makeScreenCode = async (label: string) =>
  floorLinkCodeSchema.parse(await http(`${P}/screens`, json('POST', { label })));

export const downloadExport = (from: string, to: string, personId?: string) =>
  downloadFile(exportPath(from, to, personId), `floor-phones-${from}-to-${to}.xlsx`);

/** Where a code screen keeps its device token: it shows codes without anyone signed in. */
export const SCREEN_TOKEN_KEY = 'uptimo.floor.screen';

/** This browser becomes a code screen: it trades the pair code for a device token of its own. */
export async function pairThisScreen(code: string): Promise<string> {
  const body = { code, installId: crypto.randomUUID(), model: 'code screen' };
  const reply = floorPairReplySchema.parse(
    await httpWithoutSession(`${P}/phone/pair`, json('POST', body)),
  );
  localStorage.setItem(SCREEN_TOKEN_KEY, reply.deviceToken);
  return reply.deviceToken;
}

/** The three codes now, with the code screen's own token. `unlinked` once HR unlinks the screen. */
export async function getCodes(token: string) {
  try {
    const raw = await httpWithoutSession(`${P}/screen/codes`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    return floorScreenCodesSchema.parse(raw);
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) return 'unlinked' as const;
    throw e;
  }
}
