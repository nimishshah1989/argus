import type { EditReportBody } from '@uptimo/shared';
import type { Ticket } from '../../../api.js';
import { http, idempotencyKey } from '../../../data/index.js';

/** The edit page of a ticket's report (Bhaven's review row 56). */
export const editPath = (ticketId: string): string => `/desk/${encodeURIComponent(ticketId)}/edit`;

/** An admin's edit of a breakdown's report (`PUT /api/v1/tickets/:id/report`, ADR 0214). */
export const editReport = (ticketId: string, body: EditReportBody): Promise<{ ticket: Ticket }> =>
  http<{ ticket: Ticket }>(`/api/v1/tickets/${encodeURIComponent(ticketId)}/report`, {
    method: 'PUT',
    headers: { 'Idempotency-Key': idempotencyKey() },
    body: JSON.stringify(body),
  });
