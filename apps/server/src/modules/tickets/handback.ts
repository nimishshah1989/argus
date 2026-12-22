import type { PoolClient } from 'pg';
import { apiError } from '@uptimo/shared';
import { handbackOwnOnly, type Role } from '@uptimo/domain';
import type { Outcome, Tx } from './mapper.js';
import { openTicketOn } from './repo/list.js';

/** The cell the machine was in when the ticket was reported; what the old machine row says now may have moved on. */
function cellAtReport(row: Record<string, unknown>): string | null {
  const snapshot = (row.machine_snapshot ?? {}) as { cell?: string | null };
  return snapshot.cell ?? null;
}

/** A login held to its own tickets and its own cell when it answers a sign-off (the operator, DOMAIN §3). */
const ownOnly = (tx: Tx): boolean =>
  handbackOwnOnly({ role: tx.auth.role as Role, grants: tx.auth.grants });

/** DOMAIN §3: a login held to its own tickets (the operator, unless the plant changed it) whose cell is the cell the machine was reported in may answer for it. */
export function loginInTicketCell(tx: Tx, row: Record<string, unknown>): boolean {
  const cell = cellAtReport(row);
  return cell !== null && ownOnly(tx) && tx.auth.cell === cell;
}

/**
 * A follow-up task asks production for its OK when done (Bhaven's 22 Dec note D11). Production of the machine is
 * whoever raised the breakdown the task was left behind: they may answer for it as they answer for their own ticket.
 */
export async function raisedParentOf(
  client: PoolClient,
  tx: Tx,
  row: Record<string, unknown>,
): Promise<boolean> {
  if (!row.parent_id) return false;
  const parent = await client.query(
    'SELECT raised_login_id, reported_by_person_id FROM ticket WHERE id = $1 AND tenant_id = $2',
    [row.parent_id, tx.tenantId],
  );
  const raised = parent.rows[0] as
    { raised_login_id: string | null; reported_by_person_id: string | null } | undefined;
  if (!raised) return false;
  return (
    raised.raised_login_id === tx.auth.loginId ||
    (tx.actingPersonId !== null && raised.reported_by_person_id === tx.actingPersonId)
  );
}

/**
 * A sign-off refused to a login held to its own tickets (the operator by default), which answers only for its own cell, says which cell the machine was in and
 * which is theirs, so the app can tell them where to go. That needs both cells to be known and to differ; any other
 * refusal (a login or a machine with no cell, or not an operator) stays the plain one.
 */
export function otherCellRefusal(tx: Tx, row: Record<string, unknown>, refused: Outcome): Outcome {
  if (refused.status !== 403 || tx.action !== 'handback' || !ownOnly(tx)) {
    return refused;
  }
  const machineCell = cellAtReport(row);
  if (!machineCell || !tx.auth.cell || machineCell === tx.auth.cell) return refused;
  return {
    status: 403,
    body: apiError('other_cell', 'This machine is in another cell', undefined, {
      machineCell,
      loginCell: tx.auth.cell,
    }),
  };
}

/**
 * A dispute reopens this ticket, but the database allows one open ticket per machine. If someone has meanwhile
 * reported the machine again, say so plainly instead of answering "already reported" about a different ticket.
 */
export async function reopenConflict(
  client: PoolClient,
  tx: Tx,
  ticket: { kind: string; machineId: string | null },
): Promise<Outcome | null> {
  if (tx.action !== 'handback' || tx.body.response !== 'disputed') return null;
  if (ticket.kind === 'general' || !ticket.machineId) return null;
  const other = await openTicketOn(client, tx.tenantId, ticket.machineId);
  if (!other) return null;
  return {
    status: 409,
    body: apiError(
      'reopen_blocked',
      `The sign-off cannot reopen this ticket: the machine already has an open ticket, ${other.ref}.`,
      undefined,
      {
        openTicket: {
          ticketId: other.id,
          ref: other.ref,
          reportedAt: other.reportedAt.toISOString(),
        },
      },
    ),
  };
}
