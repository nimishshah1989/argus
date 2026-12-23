import type { PoolClient } from 'pg';
import { pmStage } from '@uptimo/domain/pm-lifecycle';
import {
  pmAssignmentSchema,
  type PmOccurrenceHistory,
  type PmOccurrenceReply,
  type PmOccurrenceState,
  addDays,
} from '@uptimo/shared';
import { audit } from '../ops/index.js';
import { machinesByIds, pmPlansByIds, type MachineRow, type PmPlan } from '../plant/index.js';
import { peopleByIds, tenantInfo } from '../identity/index.js';
import {
  openBreakdownByMachine,
  pmTicketFacts,
  pmTicketsAwaitingSignature,
} from '../tickets/index.js';
import { PM_ENTITY, toleranceOf } from './core.js';
import { notFreeOnDay } from './clashes.js';
import { assignmentsOf } from './repo/assignments.js';
import { lastDoneByMachine, type OccurrenceRow } from './repo/occurrences.js';

const unique = (ids: readonly (string | null)[]): string[] => [
  ...new Set(ids.filter((id): id is string => id !== null)),
];
const iso = (at: Date | null): string | null => (at ? at.toISOString() : null);
/** The later of two plant days (they sort as text); null only when both are. */
const latest = (a: string | null, b: string | null): string | null =>
  a === null ? b : b === null || a >= b ? a : b;

/** How often the plan comes round, and the machine's last PM: its newest done date or the plan's record, if newer. */
const rhythmOf = (
  plan: PmPlan | undefined,
  lastDone: string | undefined,
): Pick<PmOccurrenceReply, 'intervalDays' | 'lastDoneOn'> => ({
  intervalDays: plan?.intervalDays ?? null,
  lastDoneOn: latest(lastDone ?? null, plan?.lastDoneOn ?? null),
});

/** What the dates of one reply are dates of: their machines and plans, each read once. */
export interface PmContext {
  machines: Map<string, MachineRow>;
  plans: Map<string, PmPlan>;
}

export async function pmContext(
  client: PoolClient,
  tenantId: string,
  rows: readonly OccurrenceRow[],
): Promise<PmContext> {
  const machines = await machinesByIds(client, tenantId, unique(rows.map((r) => r.machineId)));
  return {
    machines: new Map(machines.map((machine) => [machine.id, machine])),
    plans: await pmPlansByIds(client, tenantId, unique(rows.map((r) => r.planId))),
  };
}

/** The assignments of each date, by its id. */
function byOccurrence<T extends { occurrenceId: string }>(list: readonly T[]): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const one of list) out.set(one.occurrenceId, [...(out.get(one.occurrenceId) ?? []), one]);
  return out;
}

/** Marks the done dates whose filed report still misses a signature: the Desk's PM tab lists them for sign-off. */
async function withSignoffs(
  client: PoolClient,
  tenantId: string,
  replies: PmOccurrenceReply[],
): Promise<PmOccurrenceReply[]> {
  const done = replies.map((reply) => (reply.state === 'done' ? (reply.ticket?.id ?? null) : null));
  const unsigned = await pmTicketsAwaitingSignature(client, tenantId, unique(done));
  return replies.map((reply) =>
    reply.ticket && unsigned.has(reply.ticket.id) ? { ...reply, signoffPending: true } : reply,
  );
}

/**
 * The dates as the API returns them: machine code and cell, plan title, state and stage, the people planned on
 * each and its job. One read per table for the whole list, never one per date.
 */
export async function occurrenceReplies(
  client: PoolClient,
  tenantId: string,
  rows: readonly OccurrenceRow[],
): Promise<PmOccurrenceReply[]> {
  if (rows.length === 0) return [];
  const { machines, plans } = await pmContext(client, tenantId, rows);
  const assignments = await assignmentsOf(
    client,
    tenantId,
    rows.map((r) => r.id),
  );
  const people = await peopleByIds(client, tenantId, unique(assignments.map((a) => a.personId)));
  const names = new Map(people.map((person) => [person.id, person.name]));
  const tickets = await pmTicketFacts(client, tenantId, unique(rows.map((r) => r.ticketId)));
  const doneOn = await lastDoneByMachine(client, tenantId, [...machines.keys()]);
  const notFree = await notFreeOnDay(client, tenantId, rows, assignments);
  const byDate = byOccurrence(assignments);
  const down = await machinesDown(client, tenantId, rows, plans);
  const replies = rows.map((row): PmOccurrenceReply => {
    const mine = byDate.get(row.id) ?? [];
    const machine = machines.get(row.machineId);
    const plan = plans.get(row.planId);
    const ticket = row.ticketId ? tickets.get(row.ticketId) : undefined;
    return {
      id: row.id,
      machineId: row.machineId,
      machineCode: machine?.code ?? '',
      cell: machine?.cell ?? null,
      planId: row.planId,
      planTitle: plan?.title ?? '',
      ...rhythmOf(plan, doneOn.get(row.machineId)),
      plannedOn: row.plannedOn,
      toleranceDays: toleranceOf(plan),
      source: row.source,
      state: row.state,
      stage: pmStage(row, mine.length, ticket?.status),
      notifiedAt: iso(row.notifiedAt),
      confirmedAt: iso(row.confirmedAt),
      confirmedByPersonId: row.confirmedByPersonId,
      lockedAt: iso(row.lockedAt),
      doneOn: row.doneOn,
      targetOn: row.targetOn,
      machineShift: row.machineShift,
      routine: row.routine,
      assignments: mine.map((a) => ({
        personId: a.personId,
        name: names.get(a.personId) ?? '',
        role: a.role,
        ...(notFree.has(`${row.id}:${a.personId}`) ? { notFree: true } : {}),
      })),
      ticket:
        row.ticketId && ticket
          ? { id: row.ticketId, ref: ticket.ref, status: ticket.status }
          : null,
      ...downOf(down, row.id),
    };
  });
  return withSignoffs(client, tenantId, replies);
}

const downOf = (down: ReadonlyMap<string, { ticketId: string; ref: string }>, id: string) => {
  const breakdown = down.get(id);
  return breakdown ? { machineDown: breakdown } : {};
};

/** Dates that are over: a done or cancelled date never shows as held up. */
const ENDED: ReadonlySet<PmOccurrenceState> = new Set(['done', 'cancelled']);

/**
 * The dates held up by an open breakdown (Nimish 23 Dec): due (the window before the day has opened) or late, not
 * done, on a machine with a breakdown still open. The same rule as the calendar, so every PM page agrees.
 */
async function machinesDown(
  client: PoolClient,
  tenantId: string,
  rows: readonly OccurrenceRow[],
  plans: ReadonlyMap<string, PmPlan>,
): Promise<Map<string, { ticketId: string; ref: string }>> {
  const { time_zone: timeZone } = await tenantInfo(client, tenantId);
  const today = new Date().toLocaleDateString('en-CA', { timeZone });
  const due = rows.filter(
    (row) =>
      !ENDED.has(row.state) && addDays(row.plannedOn, -toleranceOf(plans.get(row.planId))) <= today,
  );
  if (due.length === 0) return new Map();
  const open = await openBreakdownByMachine(
    client,
    tenantId,
    due.map((row) => row.machineId),
  );
  return new Map(
    due.flatMap((row) => {
      const breakdown = open.get(row.machineId);
      return breakdown ? [[row.id, breakdown] as const] : [];
    }),
  );
}

const text = (value: unknown): string | null => (typeof value === 'string' ? value : null);
const part = (values: unknown, key: string): unknown =>
  values && typeof values === 'object' ? (values as Record<string, unknown>)[key] : undefined;
const field = (values: unknown, key: string): string | null => text(part(values, key));

/** The list of people an entry holds under `assignments`, or null when the entry is not a change of people. */
function peopleOf(values: unknown): PmOccurrenceHistory['assignmentsAfter'] {
  const list = part(values, 'assignments');
  if (!Array.isArray(list)) return null;
  const parsed = pmAssignmentSchema.array().safeParse(list);
  return parsed.success ? parsed.data : [];
}

/** The people a move to another day took off the date. */
function takenOff(values: unknown): string[] {
  const list = part(values, 'unassigned');
  return Array.isArray(list) ? list.filter((id): id is string => typeof id === 'string') : [];
}

/**
 * The date's history, oldest first, read from the audit trail: every move with its job, and every change of
 * people with the list before and after.
 */
export async function occurrenceHistory(
  client: PoolClient,
  tenantId: string,
  id: string,
): Promise<PmOccurrenceHistory[]> {
  const rows = await audit.trail(client, { tenantId, entity: PM_ENTITY, entityId: id });
  return rows.map((row) => ({
    at: row.at.toISOString(),
    action: row.action.slice(PM_ENTITY.length + 1),
    loginId: row.loginId,
    personId: field(row.after, 'by'),
    fromState: field(row.before, 'state') as PmOccurrenceState | null,
    toState: field(row.after, 'state') as PmOccurrenceState | null,
    fromDate: field(row.before, 'plannedOn'),
    toDate: field(row.after, 'plannedOn'),
    ticketId: field(row.after, 'ticketId') ?? field(row.before, 'ticketId'),
    assignmentsBefore: peopleOf(row.before),
    assignmentsAfter: peopleOf(row.after),
    unassignedPersonIds: takenOff(row.after),
    reason: field(row.after, 'reason'),
  }));
}
