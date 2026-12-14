import type { PoolClient } from 'pg';
import { pmStage } from '@uptimo/domain/pm-lifecycle';
import type { PmOccurrenceHistory, PmOccurrenceReply, PmOccurrenceState } from '@uptimo/shared';
import { peopleByIds } from '../identity/index.js';
import { audit } from '../ops/index.js';
import { machinesByIds, pmPlansByIds, type MachineRow, type PmPlan } from '../plant/index.js';
import { pmTicketFacts } from '../tickets/index.js';
import { PM_ENTITY, toleranceOf } from './core.js';
import { assignmentsOf } from './repo/assignments.js';
import type { OccurrenceRow } from './repo/occurrences.js';

const unique = (ids: readonly (string | null)[]): string[] => [
  ...new Set(ids.filter((id): id is string => id !== null)),
];
const iso = (at: Date | null): string | null => (at ? at.toISOString() : null);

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
  return rows.map((row) => {
    const mine = assignments.filter((a) => a.occurrenceId === row.id);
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
      plannedOn: row.plannedOn,
      toleranceDays: toleranceOf(plan),
      source: row.source,
      state: row.state,
      stage: pmStage(row, mine.length),
      notifiedAt: iso(row.notifiedAt),
      confirmedAt: iso(row.confirmedAt),
      confirmedByPersonId: row.confirmedByPersonId,
      lockedAt: iso(row.lockedAt),
      doneOn: row.doneOn,
      assignments: mine.map((a) => ({
        personId: a.personId,
        name: names.get(a.personId) ?? '',
        role: a.role,
      })),
      ticket:
        row.ticketId && ticket
          ? { id: row.ticketId, ref: ticket.ref, status: ticket.status }
          : null,
    };
  });
}

const text = (value: unknown): string | null => (typeof value === 'string' ? value : null);
const field = (values: unknown, key: string): string | null =>
  values && typeof values === 'object' ? text((values as Record<string, unknown>)[key]) : null;

/** The date's history, oldest first, read from the audit trail: every move and every change of people. */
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
    reason: field(row.after, 'reason'),
  }));
}
