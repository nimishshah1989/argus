import type { PoolClient } from 'pg';
import * as shared from '@uptimo/shared';
import type { Outcome, Tx } from './mapper.js';
import { lockActivePerson } from '../identity/index.js';

const FIELD_OF: Record<string, string> = {
  transfer: 'toPersonId',
  pause: 'assignToPersonId',
  assign: 'toPersonId',
};

/**
 * A transfer, a pause or an assign (ADR 0162) may hand the ticket only to a person who is on and does repairs: the
 * maintenance team or a vendor (ADR 0298), never an operator, a production head or the board's screen. Else 422.
 */
export async function checkHandoverTarget(client: PoolClient, tx: Tx): Promise<Outcome | null> {
  const field = FIELD_OF[tx.action];
  const target = field ? (tx.body[field] as string | undefined) : undefined;
  if (!field || !target) return null;
  const person = await lockActivePerson(client, tx.tenantId, target);
  if (!person) {
    return {
      status: 422,
      body: shared.apiError('validation', 'That person is switched off or unknown', field),
    };
  }
  if (shared.isRepairTeam(person.team)) return null;
  return {
    status: 422,
    body: shared.apiError(
      'validation',
      'Only the maintenance team or a vendor can take a ticket',
      field,
    ),
  };
}
