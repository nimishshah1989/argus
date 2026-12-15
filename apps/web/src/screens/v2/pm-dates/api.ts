import type {
  PmAssignmentInput,
  PmOccurrenceCommand,
  PmOccurrenceDetailReply,
  PmOccurrenceListReply,
  PmOccurrenceReply,
  PmPlanReply,
} from '@uptimo/shared';
import { http } from '../../../data/index.js';

/** The planned PM dates (ADR 0095): the server merged in PR 954; this screen only reads and moves them. */
const P = '/api/v1/pm/occurrences';
const json = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
});

export const LIST_KEY = ['pm-dates'] as const;
export const detailKey = (id: string) => ['pm-dates', id] as const;
export const PLANS_KEY = ['pm-plans', 'checklists'] as const;

export const listPmDates = (): Promise<PmOccurrenceListReply> => http(P);

export const getPmDate = (id: string): Promise<PmOccurrenceDetailReply> => http(`${P}/${id}`);

/** One move; the reply is the date as it now is, or the server's refusal as an `ApiError`. */
export const movePmDate = (
  id: string,
  command: PmOccurrenceCommand,
  body: { plannedOn?: string; reason?: string },
): Promise<PmOccurrenceReply> => http(`${P}/${id}/${command}`, json('POST', body));

/** Maintenance adds one date by hand on the machine's plan; it starts as proposed. */
export const createPmDate = (body: {
  machineId: string;
  plannedOn: string;
}): Promise<PmOccurrenceReply> => http(P, json('POST', body));

export const putPmPeople = (
  id: string,
  assignments: PmAssignmentInput[],
): Promise<PmOccurrenceReply> => http(`${P}/${id}/assignments`, json('PUT', { assignments }));

/** The plans with their checklists: maintenance planners can read them; anyone else gets a refusal and sees none. */
export const listPmPlans = (): Promise<{ items: PmPlanReply[] }> =>
  http('/api/v1/settings/pm-plans');
