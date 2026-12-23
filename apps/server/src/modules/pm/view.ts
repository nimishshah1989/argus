import type { PoolClient } from 'pg';
import { pmStage } from '@uptimo/domain/pm-lifecycle';
import {
  pmAssignmentSchema,
  type PmOccurrenceHistory,
  type PmOccurrenceReply,
  type PmOccurrenceState,
} from '@uptimo/shared';
import { audit } from '../ops/index.js';
import {
  machinesByIds,
  pmPlansByIds,
  typedPmPlanIds,
  type MachineRow,
  type PmPlan,
} from '../plant/index.js';
import { peopleByIds } from '../identity/index.js';
import { pmTicketFacts, pmTicketsAwaitingSignature } from '../tickets/index.js';
import { isDirect, PM_ENTITY, toleranceOf } from './core.js';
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

/** What the date says of its PM type (ADR 0278); a full PM says only how long it takes, when somebody has said. */
const typeOf = (
  plan: PmPlan | undefined,
): Pick<PmOccurrenceReply, 'typeName' | 'standardMinutes' | 'direct'> => ({
  ...(plan?.type ? { typeName: plan.type.name } : {}),
  ...(plan?.standardMinutes ? { standardMinutes: plan.standardMinutes } : {}),
  ...(isDirect(plan) ? { direct: true as const } : {}),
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

/** Who is on a date, with a mark on anyone who is not free that day. */
function peopleOn(
  row: OccurrenceRow,
  assigned: ReadonlyArray<{
    personId: string;
    role: PmOccurrenceReply['assignments'][number]['role'];
  }>,
  read: { names: Map<string, string>; notFree: ReadonlySet<string> },
): PmOccurrenceReply['assignments'] {
  return assigned.map((a) => ({
    personId: a.personId,
    name: read.names.get(a.personId) ?? '',
    role: a.role,
    ...(read.notFree.has(`${row.id}:${a.personId}`) ? { notFree: true as const } : {}),
  }));
}

/** The date's own facts, exactly as stored. */
const factsOf = (row: OccurrenceRow) => ({
  id: row.id,
  machineId: row.machineId,
  planId: row.planId,
  plannedOn: row.plannedOn,
  source: row.source,
  state: row.state,
  notifiedAt: iso(row.notifiedAt),
  confirmedAt: iso(row.confirmedAt),
  confirmedByPersonId: row.confirmedByPersonId,
  lockedAt: iso(row.lockedAt),
  doneOn: row.doneOn,
  targetOn: row.targetOn,
  machineShift: row.machineShift,
  routine: row.routine,
});

/** The date's machine and plan in words; a PM of another type leaves out the full PM's last day. */
function planFacts(row: OccurrenceRow, context: PmContext, doneOn: Map<string, string>) {
  const machine = context.machines.get(row.machineId);
  const plan = context.plans.get(row.planId);
  return {
    machineCode: machine?.code ?? '',
    cell: machine?.cell ?? null,
    planTitle: plan?.title ?? '',
    ...rhythmOf(plan, plan?.type ? undefined : doneOn.get(row.machineId)),
    ...typeOf(plan),
    toleranceDays: toleranceOf(plan),
  };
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
  const context = await pmContext(client, tenantId, rows);
  const assignments = await assignmentsOf(
    client,
    tenantId,
    rows.map((r) => r.id),
  );
  const people = await peopleByIds(client, tenantId, unique(assignments.map((a) => a.personId)));
  const names = new Map(people.map((person) => [person.id, person.name]));
  const tickets = await pmTicketFacts(client, tenantId, unique(rows.map((r) => r.ticketId)));
  const typed = await typedPmPlanIds(client, tenantId);
  const doneOn = await lastDoneByMachine(client, tenantId, [...context.machines.keys()], typed);
  const notFree = await notFreeOnDay(client, tenantId, rows, assignments);
  const byDate = byOccurrence(assignments);
  const replies = rows.map((row): PmOccurrenceReply => {
    const mine = byDate.get(row.id) ?? [];
    const ticket = row.ticketId ? tickets.get(row.ticketId) : undefined;
    return {
      ...factsOf(row),
      ...planFacts(row, context, doneOn),
      stage: pmStage(row, mine.length, ticket?.status),
      assignments: peopleOn(row, mine, { names, notFree }),
      ticket:
        row.ticketId && ticket
          ? { id: row.ticketId, ref: ticket.ref, status: ticket.status }
          : null,
    };
  });
  return withSignoffs(client, tenantId, replies);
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
