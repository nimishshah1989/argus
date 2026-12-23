import type { PoolClient } from 'pg';
import { pmStage } from '@uptimo/domain/pm-lifecycle';
import {
  AFTER_PM_DAYS,
  pmBreakdownsAfter,
  pmOnTime,
  pmOverdueList,
  type PmFigureDate,
} from '@uptimo/domain/pm-figures';
import { addDays, plantDayOf, type PmFiguresQuery, type PmFiguresReply } from '@uptimo/shared';
import { tenantInfo } from '../identity/index.js';
import { machinesByIds, typedPmPlanIds } from '../plant/index.js';
import { breakdownsReportedBetween, pmTicketsClosedBetween } from '../tickets/index.js';
import { toleranceOf } from './core.js';
import { assignmentsOf } from './repo/assignments.js';
import {
  occurrencesPlannedBetween,
  openOccurrencesBefore,
  ticketsWithDate,
  type OccurrenceRow,
} from './repo/occurrences.js';
import { pmContext, type PmContext } from './view.js';

type OpenState = PmFiguresReply['overdue'][number]['state'];

const figureDate = (row: OccurrenceRow, context: PmContext): PmFigureDate => ({
  id: row.id,
  machineId: row.machineId,
  plannedOn: row.plannedOn,
  state: row.state,
  doneOn: row.doneOn,
  hasJob: row.ticketId !== null,
  toleranceDays: toleranceOf(context.plans.get(row.planId)),
});

function machineOf(context: PmContext, machineId: string) {
  const machine = context.machines.get(machineId);
  return { machineId, machineCode: machine?.code ?? '', cell: machine?.cell ?? null };
}

/** The breakdowns that could follow the done PMs of the period: one read, from the first done day on. */
async function breakdownsAfterDone(
  client: PoolClient,
  tenantId: string,
  done: readonly PmFigureDate[],
  window: { days: number; timeZone: string },
) {
  if (done.length === 0) return [];
  const doneDays = done.map((date) => date.doneOn as string).sort();
  const rows = await breakdownsReportedBetween(client, tenantId, {
    machineIds: [...new Set(done.map((date) => date.machineId))],
    from: doneDays[0]!,
    to: addDays(doneDays[doneDays.length - 1]!, window.days),
  });
  return rows.map((row) => ({
    ticketId: row.id,
    ref: row.ref,
    machineId: row.machineId,
    reportedOn: plantDayOf(row.reportedAt.toISOString(), window.timeZone),
  }));
}

/** The period's closed PM jobs that no planned date holds, as done dates on their close day (id: the job's). */
async function closedJobsWithoutDate(
  client: PoolClient,
  tenantId: string,
  range: { from: string; to: string; timeZone: string },
): Promise<PmFigureDate[]> {
  const closed = await pmTicketsClosedBetween(client, tenantId, range);
  const held = await ticketsWithDate(
    client,
    tenantId,
    closed.map((job) => job.ticketId),
  );
  return closed
    .filter((job) => !held.has(job.ticketId))
    .map((job) => ({
      id: job.ticketId,
      machineId: job.machineId,
      plannedOn: job.closedOn,
      state: 'done' as const,
      doneOn: job.closedOn,
      hasJob: true,
      toleranceDays: 1,
    }));
}

/** The overdue list as the route returns it: each date with its machine and the stage a screen shows. */
async function overdueRows(
  client: PoolClient,
  tenantId: string,
  rows: readonly OccurrenceRow[],
  q: { context: PmContext; today: string },
): Promise<PmFiguresReply['overdue']> {
  const rowOf = new Map(rows.map((row) => [row.id, row]));
  const overdue = pmOverdueList(
    rows.map((row) => figureDate(row, q.context)),
    q.today,
  );
  const assigned = await assignmentsOf(
    client,
    tenantId,
    overdue.map((date) => date.id),
  );
  return overdue.map((date) => ({
    id: date.id,
    ...machineOf(q.context, date.machineId),
    plannedOn: date.plannedOn,
    daysOverdue: date.daysOverdue,
    toleranceDays: date.toleranceDays,
    state: date.state as OpenState,
    stage: pmStage(rowOf.get(date.id)!, assigned.filter((a) => a.occurrenceId === date.id).length),
    pastTolerance: date.pastTolerance,
    inProgress: date.inProgress,
  }));
}

/**
 * The PM figures of a period (ADR 0098), computed by the pure rules from the planned dates: PM on time and the
 * missed dates of the period, the overdue list as of today, and the breakdowns that followed the period's done PMs.
 * A breakdown is read through the tickets module; nothing is written.
 */
export async function pmFiguresFor(
  client: PoolClient,
  tenantId: string,
  query: PmFiguresQuery,
  now: Date = new Date(),
): Promise<PmFiguresReply> {
  const { time_zone: timeZone } = await tenantInfo(client, tenantId);
  const today = plantDayOf(now.toISOString(), timeZone);
  // These are the full PM's figures: a weekly check of ten minutes would drown them (ADR 0278).
  const other = new Set(await typedPmPlanIds(client, tenantId));
  const full = (rows: OccurrenceRow[]) => rows.filter((row) => !other.has(row.planId));
  const periodRows = full(await occurrencesPlannedBetween(client, tenantId, query));
  const openRows = full(await openOccurrencesBefore(client, tenantId, today));
  const context = await pmContext(client, tenantId, [...periodRows, ...openRows]);
  // A PM job closed with no planned date (history from before ADR 0095) is a done PM too; it has no day to be on
  // time against, so it counts only towards the breakdowns after PM (demo check, 23 Dec).
  const jobs = await closedJobsWithoutDate(client, tenantId, { ...query, timeZone });
  const missing = [...new Set(jobs.map((job) => job.machineId))].filter(
    (machineId) => !context.machines.has(machineId),
  );
  for (const machine of await machinesByIds(client, tenantId, missing))
    context.machines.set(machine.id, machine);

  const period = periodRows.map((row) => figureDate(row, context));
  const done = [...period, ...jobs].filter((date) => date.state === 'done' && date.doneOn !== null);
  const after = pmBreakdownsAfter(
    [...period, ...jobs],
    await breakdownsAfterDone(client, tenantId, done, { days: AFTER_PM_DAYS, timeZone }),
    today,
  );
  return {
    from: query.from,
    to: query.to,
    today,
    onTime: pmOnTime(period, today),
    overdue: await overdueRows(client, tenantId, openRows, { context, today }),
    missed: period
      .filter((date) => date.state === 'missed')
      .map((date) => ({
        id: date.id,
        ...machineOf(context, date.machineId),
        plannedOn: date.plannedOn,
        toleranceDays: date.toleranceDays,
      })),
    breakdownsAfter: {
      ...after,
      machines: after.machines.map((m) => ({ ...m, ...machineOf(context, m.machineId) })),
      rows: after.rows.map((row) => ({ ...row, ...machineOf(context, row.machineId) })),
    },
  };
}
