import type { PoolClient } from 'pg';
import * as tm from './mapper.js';
import * as sql from './repo/ticket.js';
import * as repo from './repo/tasks.js';
import { buildRaiseExtras, buildRaised, loadSeverityMatrix } from './severity.js';

type Row = Record<string, unknown>;

/**
 * How a follow-up task is left behind a ticket: the child ticket and the line on its root's history. A close's
 * `task` and a PM report's follow-up (ADR 0097) both go through `leaveTask`.
 */

/** The machine a task is about: the closed ticket's own, or the one its parent's snapshot names. */
function machineOf(row: Row): { snapshot: Record<string, unknown>; place: string | null } {
  const snapshot = { ...((row.machine_snapshot as Record<string, unknown> | null) ?? {}) };
  if (row.machine_id) snapshot.id = row.machine_id;
  return {
    snapshot,
    place: (snapshot.code as string | undefined) ?? (row.location as string | null),
  };
}

/** A task as a close leaves it. A PM job's follow-up has no reason of the plant's list: its text says why (ADR 0097). */
export interface LeftTask {
  text: string;
  reasonCode: string | null;
  expectedOn?: string;
  /** Kept from production's logins (Bhaven's note D9); production sees a task unless this is set. */
  internal?: boolean;
}

/** Raises the child ticket (a `WR-` work request of type "Pending task") and points it at the root breakdown. */
async function raiseTask(
  client: PoolClient,
  tx: tm.Tx,
  loaded: tm.LoadedCtx,
  task: LeftTask,
): Promise<{ id: string; ref: string; parentId: string }> {
  const parentId = (loaded.row.parent_id as string | null) ?? tx.ticketId;
  const { snapshot, place } = machineOf(loaded.row);
  const body = {
    kind: 'general',
    problem: task.text,
    location: place ?? undefined,
    workType: 'Pending task',
    reportedByRole: 'Maintenance',
  };
  const now = new Date();
  const matrix = await loadSeverityMatrix(client, tx.tenantId);
  const raised = buildRaised({
    ref: await sql.allocateRef(client, tx.tenantId, 'general'),
    body,
    loginId: tx.auth.loginId,
    reportedByPersonId: tx.actingPersonId,
    now,
    criticality: null,
    severityMatrix: matrix,
  });
  raised.ticket.figures = tm.recomputeFigures(raised.ticket, raised.events, raised.segments, {
    overrides: {},
    now,
  });
  await sql.insertTicket(
    client,
    tx.tenantId,
    raised.ticket,
    buildRaiseExtras(snapshot, body, null, matrix),
  );
  await sql.persistEvents(client, tx.tenantId, raised.ticket.id, {
    events: raised.events,
    startSeq: 0,
    idempotencyKey: tx.key,
    loginId: tx.auth.loginId,
    actingPersonId: tx.actingPersonId,
    textFor: () => task.text,
  });
  await sql.persistSegments(client, tx.tenantId, raised.ticket.id, { ...raised, endReason: null });
  await repo.linkTask(client, {
    ticketId: raised.ticket.id,
    parentId,
    reasonCode: task.reasonCode,
    expectedOn: task.expectedOn ?? null,
  });
  return { id: raised.ticket.id, ref: raised.ticket.ref, parentId };
}

/**
 * Leaves one task behind a ticket: the child ticket, and the line on the root's history that says so. In the
 * caller's transaction; `ticket` has its sequence number moved on when the root is the ticket being written.
 */
export async function leaveTask(
  client: PoolClient,
  tx: tm.Tx,
  loaded: tm.LoadedCtx,
  left: { task: LeftTask; ticket: { lastEventSeq: number; closedAt: Date | null } },
): Promise<{ id: string; ref: string }> {
  const { task, ticket } = left;
  const created = await raiseTask(client, tx, loaded, task);
  const seq = await repo.appendParentEvent(client, {
    tenantId: tx.tenantId,
    loginId: tx.auth.loginId,
    actingPersonId: tx.actingPersonId,
    at: ticket.closedAt ?? new Date(),
    parentId: created.parentId,
    key: `${tx.key}#left`,
    text: task.text,
    reasonCode: task.reasonCode,
    task: {
      id: created.id,
      ref: created.ref,
      stage: 'left',
      expectedOn: task.expectedOn ?? null,
      downMin: null,
      ...(task.internal ? { internal: true } : {}),
    },
  });
  if (created.parentId === tx.ticketId) ticket.lastEventSeq = seq;
  return { id: created.id, ref: created.ref };
}
