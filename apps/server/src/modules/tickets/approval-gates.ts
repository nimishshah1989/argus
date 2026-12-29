import type { FastifyInstance } from 'fastify';
import { canCorrect } from '@uptimo/domain';
import { addApprovalGate } from '../../kernel/index.js';
import { actorOf } from '../plant/index.js';
import { ticketRowById } from './repo/list.js';

/**
 * "Correct a closed breakdown (times, cause)" (S87, ADR 0349): the report edit and the admin's correction of a ticket
 * that is closed wait for the plant head when that approval is on. A ticket still open is fixed as before.
 */
export function registerTicketApprovalGates(app: FastifyInstance): void {
  for (const [method, url] of [
    ['PUT', '/api/v1/tickets/:id/report'],
    ['POST', '/api/v1/tickets/:id/correct'],
  ] as const)
    addApprovalGate(app, {
      kind: 'closedBreakdown',
      method,
      url,
      check: async (tx, request, auth) => {
        if (!canCorrect(actorOf(auth))) return null;
        const id = (request.params as { id: string }).id;
        if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
        const ticket = await ticketRowById(tx, auth.tenantId, id);
        if (!ticket || ticket.status !== 'closed') return null;
        return {
          subject: String(ticket.ref),
          detail: url.endsWith('/report') ? 'report times and cause' : 'correction',
        };
      },
    });
}
