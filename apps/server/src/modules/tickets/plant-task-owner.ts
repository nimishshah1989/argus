import type { PoolClient } from 'pg';
import { DEFAULT_GRANTS, has, type Role } from '@uptimo/domain';
import { apiError } from '@uptimo/shared';
import * as tm from './mapper.js';
import { isTaskOwner, isTaskTicket } from './repo/task-series.js';

/**
 * Whoever a plant task is assigned to may start, pause, resume, update and close that one task, whatever their role
 * (ADR 0450 point 9): cleaning and kaizen are often an operator's own work. Nothing else changes: the extra rights are
 * added to this one command on this one ticket, and only when the ticket is a `task` assigned to the acting person.
 */
export const TASK_OWNER_ACTIONS: ReadonlySet<tm.CommandAction> = new Set([
  'start',
  'pause',
  'resume',
  'update',
  'close',
]);

/**
 * Whether this login could ever be a task's owner: it works on the floor (raises tickets). A role stripped of every
 * right is refused before its body is read, like any other command.
 */
export function mayOwnTasks(action: tm.CommandAction, auth: tm.Tx['auth']): boolean {
  return (
    TASK_OWNER_ACTIONS.has(action) &&
    auth.personId !== null &&
    has({ role: auth.role as Role, grants: auth.grants }, 'tickets.raise')
  );
}

/** The command's auth with the task owner's rights when the acting person owns this task; null when they do not. */
export async function taskOwnerAuth(client: PoolClient, tx: tm.Tx): Promise<tm.Tx['auth'] | null> {
  if (!mayOwnTasks(tx.action, tx.auth)) return null;
  if (!(await isTaskOwner(client, tx.tenantId, tx.ticketId, tx.actingPersonId))) return null;
  const held = tx.auth.grants ?? DEFAULT_GRANTS[tx.auth.role as Role] ?? [];
  // The owner closes their own task even when someone else started it (the starter leads the ticket).
  const close = tx.action === 'close' ? ['tickets.close_any'] : [];
  return {
    ...tx.auth,
    grants: [...new Set([...held, 'tickets.work', 'tickets.close_own', ...close])],
  };
}

const FORBIDDEN: tm.Outcome = {
  status: 403,
  body: apiError('forbidden', 'You do not have permission for this action'),
};

/**
 * The person a plant task is assigned to works that one task whatever their role (ADR 0450): swaps in the owner's
 * rights (closing included when another person started it), or refuses when the login could not run this command at
 * all. Null means carry on.
 */
export async function asTaskOwner(client: PoolClient, tx: tm.Tx): Promise<tm.Outcome | null> {
  // Cancelling a plant task is for whoever plans tasks (supervisor, head, admin), not the person doing it.
  if (
    tx.action === 'cancel' &&
    !has({ role: tx.auth.role as Role, grants: tx.auth.grants }, 'tickets.assign') &&
    (await isTaskTicket(client, tx.tenantId, tx.ticketId))
  )
    return FORBIDDEN;
  const owner = await taskOwnerAuth(client, tx);
  if (owner) {
    tx.auth = owner;
    return null;
  }
  return tm.mayEverRun(tx.action, tx.auth) ? null : FORBIDDEN;
}
