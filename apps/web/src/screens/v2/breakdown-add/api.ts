import type { Ticket } from '../../../api.js';
import { http, idempotencyKey } from '../../../data/index.js';
import type { PastRequest } from './model.js';

/** The Breakdown log's address; the form's Back goes there. */
export const LOG_PATH = '/analytics/breakdowns';
/** The form's own address (Bhaven's review row 58). */
export const ADD_PATH = '/analytics/breakdowns/new';

/** A breakdown that already happened, filed closed with its report (`POST /api/v1/tickets/past`). */
export const addPast = (body: PastRequest): Promise<{ ticket: Ticket }> =>
  http<{ ticket: Ticket }>('/api/v1/tickets/past', {
    method: 'POST',
    headers: { 'Idempotency-Key': idempotencyKey() },
    body: JSON.stringify(body),
  });
