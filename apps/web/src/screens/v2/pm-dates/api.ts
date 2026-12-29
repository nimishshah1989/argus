import type {
  PmAssignmentInput,
  PmOccurrenceCommand,
  PmOccurrenceDetailReply,
  PmNextBestReply,
  PmOccurrenceListReply,
  PmOccurrenceReply,
  PmPlanReply,
  PmFiguresReply,
} from '@uptimo/shared';
import { getMe } from '../../../api.js';
import { http, runCommand } from '../../../data/index.js';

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

export const nextBestKey = (id: string) => ['pm-dates', id, 'next-best'] as const;

/** The days to offer when a date has to move, by the server's rule (ADR 0098): best first, at most three. */
export const getNextBest = (id: string): Promise<PmNextBestReply> => http(`${P}/${id}/next-best`);

export const getPmDate = (id: string): Promise<PmOccurrenceDetailReply> => http(`${P}/${id}`);

/**
 * "Start the job now" is one press: the job is raised, and the work on it starts for whoever pressed, so it opens on its
 * ticks. When other people were put on the date the press is for them: the job waits for one of them to start it. A
 * start of work the server refuses (a lockout to confirm first, a role that does no repair work) leaves the job raised,
 * and its page says what is needed.
 */
async function beginWork(started: PmOccurrenceReply): Promise<void> {
  const { ticket, assignments } = started;
  if (ticket?.status !== 'open') return;
  try {
    const { user } = await getMe();
    if (assignments.length > 0 && !assignments.some((a) => a.personId === user.actingPersonId))
      return;
    await runCommand(ticket.id, 'start', {});
  } catch {
    // The job is raised either way; its own page offers "Start work" with the reason.
  }
}

/** One move; the reply is the date as it now is, or the server's refusal as an `ApiError`. */
export async function movePmDate(
  id: string,
  command: PmOccurrenceCommand,
  body: { plannedOn?: string; reason?: string },
): Promise<PmOccurrenceReply> {
  const moved = await http<PmOccurrenceReply>(`${P}/${id}/${command}`, json('POST', body));
  if (command === 'start') await beginWork(moved);
  return moved;
}

export const putPmPeople = (
  id: string,
  assignments: PmAssignmentInput[],
): Promise<PmOccurrenceReply> => http(`${P}/${id}/assignments`, json('PUT', { assignments }));

/** The plans with their checklists: maintenance planners can read them; anyone else gets a refusal and sees none. */
export const listPmPlans = (): Promise<{ items: PmPlanReply[] }> =>
  http('/api/v1/settings/pm-plans');
/** One machine's own plan and its type's fallback plan: what a machine page needs, without every other checklist. */
export const listMachinePmPlans = (
  machineId: string,
  category: string,
): Promise<{ items: PmPlanReply[] }> =>
  http(
    `/api/v1/settings/pm-plans?machineId=${encodeURIComponent(machineId)}&category=${encodeURIComponent(category)}`,
  );

export const figuresKey = (period: { from: string; to: string }) =>
  ['pm-dates', 'figures', period.from, period.to] as const;

/** How PM went over a period (ADR 0098): on time, the overdue list and breakdowns after a PM. */
export const getPmFigures = (period: { from: string; to: string }): Promise<PmFiguresReply> =>
  http(`/api/v1/pm/figures?${new URLSearchParams(period).toString()}`);

/** `POST /pm/occurrences`: one date by hand on the machine's plan, waiting for production's agreement. */
export const addPmDate = (machineId: string, plannedOn: string): Promise<PmOccurrenceReply> =>
  http(P, json('POST', { machineId, plannedOn }));
