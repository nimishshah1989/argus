import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { raiseTicket } from '@uptimo/domain';
import type { AssignReason } from '@uptimo/domain/plant-tasks';
import { TASK_CHANNEL, type TaskDetail } from '@uptimo/shared';
import * as tm from './mapper.js';
import * as sql from './repo/ticket.js';
import { setTaskColumns } from './repo/task-series.js';
import { buildRaiseExtras, loadSeverityMatrix } from './severity.js';

/** What a plant task is raised with: a one-off from the form, or a day of a repeating series (ADR 0450). */
export interface TaskRaise {
  tenantId: string;
  title: string;
  location: string | null;
  detail: TaskDetail;
  seriesId: string | null;
  day: string;
  assigneeId: string | null;
  /** Why the task went to whom it went to; kept on the raise so the history says it. */
  assignedBecause: AssignReason | 'chosen';
  loginId: string | null;
  personId: string | null;
  /** The request's idempotency key, or the nightly job's `task:<series>:<day>`. */
  key: string;
  at?: Date;
}

/**
 * Raises one plant task: a work request (kind `general`, a `WR-` number) through the `task` channel, with no machine,
 * its checklist copied in with no answers, its day, and the person it is assigned to. Runs in the caller's transaction.
 */
export async function raisePlantTask(
  client: PoolClient,
  input: TaskRaise,
): Promise<{ id: string; ref: string }> {
  const at = input.at ?? new Date();
  const matrix = await loadSeverityMatrix(client, input.tenantId);
  const body = {
    kind: 'general',
    channel: TASK_CHANNEL,
    problem: input.title,
    location: input.location ?? undefined,
  };
  const raised = raiseTicket({
    id: randomUUID(),
    ref: await sql.allocateRef(client, input.tenantId, 'general'),
    kind: 'general',
    machineId: null,
    machineCriticality: null,
    severityMatrix: matrix,
    urgent: false,
    problem: input.title,
    reportedAt: at,
    raisedLoginId: input.loginId,
    reportedByPersonId: input.personId,
    selfStarted: false,
    startNow: false,
  });
  raised.ticket.figures = tm.recomputeFigures(raised.ticket, raised.events, raised.segments, {
    overrides: {},
    now: at,
  });
  await sql.insertTicket(
    client,
    input.tenantId,
    raised.ticket,
    buildRaiseExtras({}, body, null, matrix),
  );
  await persistRaise(client, input, raised);
  const detail: TaskDetail = {
    ...input.detail,
    checklist: input.detail.checklist.map(({ id, label }) => ({ id, label, ok: null })),
  };
  await setTaskColumns(client, input.tenantId, raised.ticket.id, {
    seriesId: input.seriesId,
    detail,
    day: input.day,
    assigneeId: input.assigneeId,
  });
  return { id: raised.ticket.id, ref: raised.ticket.ref };
}

/** The raise's events, with who the task went to and why on the audit record. */
async function persistRaise(
  client: PoolClient,
  input: TaskRaise,
  raised: ReturnType<typeof raiseTicket>,
): Promise<void> {
  await sql.persistEvents(client, input.tenantId, raised.ticket.id, {
    events: raised.events,
    startSeq: 0,
    idempotencyKey: input.key,
    loginId: input.loginId,
    actingPersonId: input.personId,
    textFor: () => input.title,
    // Not `task`: that key is a breakdown's follow-up task, which the ticket history reads and draws.
    payloadFor: () => ({
      plantTask: {
        seriesId: input.seriesId,
        day: input.day,
        assigneeId: input.assigneeId,
        assignedBecause: input.assignedBecause,
      },
    }),
  });
}
