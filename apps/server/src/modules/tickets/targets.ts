import type { PoolClient } from 'pg';
import * as shared from '@uptimo/shared';
import type { Outcome, Tx } from './mapper.js';
import { lockActivePerson, loginRolesOf } from '../identity/index.js';

const FIELD_OF: Record<string, string> = {
  transfer: 'toPersonId',
  pause: 'assignToPersonId',
  assign: 'toPersonId',
};

/** Sign-ins that never repair: a person whose every sign-in is one of these is not handed a ticket. */
const NO_REPAIR_ROLES = new Set(['operator', 'board', 'plant_head']);

/** A repair team, and not someone who signs in only as an operator, the board's screen or the plant head. */
async function doesRepairs(
  client: PoolClient,
  tenantId: string,
  person: { id: string; team: string },
): Promise<boolean> {
  if (!shared.isRepairTeam(person.team)) return false;
  const roles = await loginRolesOf(client, tenantId, person.id);
  return roles.length === 0 || roles.some((role) => !NO_REPAIR_ROLES.has(role));
}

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
  if (await doesRepairs(client, tx.tenantId, person)) return null;
  return {
    status: 422,
    body: shared.apiError(
      'validation',
      'Only the maintenance team or a vendor can take a ticket',
      field,
    ),
  };
}
