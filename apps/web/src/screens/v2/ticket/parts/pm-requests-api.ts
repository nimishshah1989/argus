import type { PmRequestItem, PmRequestsReply, PmUpcomingReply } from '@uptimo/shared';
import { http } from '../../../../data/index.js';

/** Production's requests on a planned PM (ADR 0316): the Floor's list, one PM's requests, ask and answer. */
const P = '/api/v1/pm';
const body = (method: string, value: unknown): RequestInit => ({
  method,
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(value),
});

/** One PM is asked for by its job (the ticket page, the checklist) or by its date (the PM date page). */
export type RequestsOf = { ticketId: string } | { occurrenceId: string };

/** Every read of requests starts with this key, so one write refreshes them all. */
export const REQUESTS_KEY = ['pm-requests'] as const;
export const requestsKey = (of: RequestsOf) => [...REQUESTS_KEY, of] as const;
export const UPCOMING_KEY = [...REQUESTS_KEY, 'upcoming'] as const;

export const getUpcomingPm = (): Promise<PmUpcomingReply> => http(`${P}/upcoming`);

export const getPmRequests = (of: RequestsOf): Promise<PmRequestsReply> =>
  http(`${P}/requests?${new URLSearchParams(of).toString()}`);

export const askOnPm = (id: string, text: string): Promise<PmRequestItem> =>
  http(`${P}/occurrences/${id}/requests`, body('POST', { text }));

export const answerPmRequest = (
  id: string,
  requestId: string,
  answer: string,
): Promise<PmRequestItem> =>
  http(`${P}/occurrences/${id}/requests/${requestId}`, body('PUT', { answer }));
