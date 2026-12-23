import type { PoolClient } from 'pg';
import {
  pmCalendar,
  pmDayChecks,
  type PmCalendarDate,
  type PmCalendarPlan,
  type PmCalendarTicket,
  type PmCheckTicks,
  type PmTypedCalendarPlan,
} from '@uptimo/domain';
import { addDays, type PmCalendarItem, type PmCalendarReply } from '@uptimo/shared';
import { tenantInfo } from '../identity/index.js';
import {
  machinesByIds,
  pmPlansForScheduling,
  typedPmPlanIds,
  typedPmPlans,
} from '../plant/index.js';
import {
  pmTicketsAwaitingSignature,
  pmTicketsClosedBetween,
  pmTicketsForCalendar,
} from '../tickets/index.js';
import {
  listOccurrences,
  machinesWithOpenOccurrence,
  ticketsWithDate,
} from './repo/occurrences.js';
import { checksBetween, lastChecksBefore } from './repo/checks.js';
import { occurrenceReplies } from './view.js';

/** The widest tolerance a plan can have (`pmToleranceDays`): a day this far outside the range can still crowd it. */
const MARGIN_DAYS = 15;

type Range = { from: string; to: string };

/** The planned PM dates around the range, as the calendar reads them: machine code, plan title, stage and job. */
async function datesAround(
  client: PoolClient,
  tenantId: string,
  range: Range,
): Promise<PmCalendarDate[]> {
  const rows = await listOccurrences(client, tenantId, {
    from: addDays(range.from, -MARGIN_DAYS),
    to: addDays(range.to, MARGIN_DAYS),
  });
  return (await occurrenceReplies(client, tenantId, rows)).map((date) => ({
    occurrenceId: date.id,
    planId: date.planId,
    machineId: date.machineId,
    machineCode: date.machineCode,
    title: date.planTitle,
    plannedOn: date.plannedOn,
    targetOn: date.targetOn,
    toleranceDays: date.toleranceDays,
    stage: date.stage,
    ticketId: date.ticket?.id ?? null,
    ...(date.ticket ? { jobStatus: date.ticket.status } : {}),
    ...(date.typeName ? { typeName: date.typeName } : {}),
  }));
}

/**
 * What stands in where a machine has no live date: its effective plan's next due (only for a machine with no open
 * date anywhere, so a date months ahead is never shadowed by a projection), and the open PM jobs. Scrapped machines
 * are left out.
 */
async function undatedWork(
  client: PoolClient,
  tenantId: string,
  timeZone: string,
): Promise<{ plans: PmCalendarPlan[]; tickets: PmCalendarTicket[] }> {
  const allPlans = await pmPlansForScheduling(client, tenantId);
  const dated = await machinesWithOpenOccurrence(
    client,
    tenantId,
    allPlans.map((plan) => plan.machineId),
    await typedPmPlanIds(client, tenantId),
  );
  const plans = allPlans.filter((plan) => !dated.has(plan.machineId));
  const tickets = await pmTicketsForCalendar(client, tenantId);
  const ids = [...new Set([...plans, ...tickets].map((one) => one.machineId))];
  const machines = new Map(
    (await machinesByIds(client, tenantId, ids)).map((machine) => [machine.id, machine]),
  );
  const codeOf = (machineId: string): string | null => {
    const machine = machines.get(machineId);
    return machine && machine.status !== 'scrapped' ? machine.code : null;
  };
  const plantDay = (at: Date): string => at.toLocaleDateString('en-CA', { timeZone });
  return {
    plans: plans.flatMap((plan) => {
      const machineCode = codeOf(plan.machineId);
      if (machineCode === null) return [];
      const { id: planId, machineId, title, createdAt, lastDoneOn, intervalDays } = plan;
      return [
        {
          planId,
          machineId,
          machineCode,
          title,
          createdAt: createdAt.toISOString(),
          lastDoneOn,
          intervalDays,
        },
      ];
    }),
    tickets: tickets.flatMap((ticket) => {
      const machineCode = codeOf(ticket.machineId);
      if (machineCode === null) return [];
      return [
        {
          ticketId: ticket.ticketId,
          machineId: ticket.machineId,
          machineCode,
          title: ticket.title,
          scheduledOn: ticket.scheduledOn ?? plantDay(ticket.reportedAt),
          started: ticket.status !== 'open' || ticket.startedAt !== null,
        },
      ];
    }),
  };
}

/** The other PM types of every machine, as the calendar plans them round after round (ADR 0278). */
async function otherTypes(client: PoolClient, tenantId: string): Promise<PmTypedCalendarPlan[]> {
  const plans = await typedPmPlans(client, tenantId);
  const ids = [...new Set(plans.map((plan) => plan.machineId))];
  const codes = new Map(
    (await machinesByIds(client, tenantId, ids)).map((machine) => [machine.id, machine.code]),
  );
  return plans.map((plan) => ({
    planId: plan.id,
    machineId: plan.machineId,
    machineCode: codes.get(plan.machineId) ?? '',
    title: plan.type.name,
    createdAt: plan.createdAt.toISOString(),
    lastDoneOn: plan.lastDoneOn,
    intervalDays: plan.intervalDays,
    typeId: plan.type.id,
    doneBy: plan.type.doneBy,
    askProduction: plan.type.askProduction,
  }));
}

/** What was ticked at the machines in the range, and the last tick before it, by machine and type (ADR 0278). */
async function ticksIn(
  client: PoolClient,
  tenantId: string,
  range: Range,
): Promise<(plan: PmTypedCalendarPlan) => PmCheckTicks> {
  const found = new Map<string, { days: string[]; notOk: string[] }>();
  const of = (one: { machineId: string; typeId: string }) => {
    const key = `${one.machineId} ${one.typeId}`;
    const ticks = found.get(key) ?? { days: [], notOk: [] };
    found.set(key, ticks);
    return ticks;
  };
  for (const row of await lastChecksBefore(client, tenantId, range.from))
    of(row).days.push(row.doneOn);
  for (const row of await checksBetween(client, tenantId, range)) {
    of(row).days.push(row.doneOn);
    if (row.points.some((point) => !point.ok)) of(row).notOk.push(row.doneOn);
  }
  return of;
}

/**
 * The calendar read (ADR 0148, after 50a's R2): the plant's planned PM dates around the range are the truth. A
 * machine with no live date anywhere falls back to its effective plan's next due, and an open PM job that no date
 * holds (history from before ADR 0095) still shows as itself. Nothing is written.
 */
export async function pmCalendarFor(
  client: PoolClient,
  tenantId: string,
  range: Range,
  now: Date = new Date(),
): Promise<PmCalendarReply> {
  const { time_zone: timeZone } = await tenantInfo(client, tenantId);
  const today = now.toLocaleDateString('en-CA', { timeZone });
  const dates = await datesAround(client, tenantId, range);
  const { plans, tickets } = await undatedWork(client, tenantId, timeZone);
  const typed = await otherTypes(client, tenantId);
  const calendar = pmCalendar(plans, tickets, { ...range, today, timeZone, typed }, dates);
  const ticks = typed.length > 0 ? await ticksIn(client, tenantId, range) : undefined;
  const checks = pmDayChecks(typed, { ...range, today, timeZone }, ticks);
  const closed = await closedJobsWithoutDate(client, tenantId, { ...range, timeZone });
  const items = [...withFrequency(calendar.items, plans), ...closed];
  return {
    from: range.from,
    to: range.to,
    today,
    cap: calendar.cap,
    items,
    ...(checks.length > 0 ? { checks } : {}),
  };
}

/**
 * The PM jobs closed in the range that no planned date holds (history from before ADR 0095, a job raised by hand):
 * each prints as a done PM on the day it was closed, so every completed PM shows green (demo check, 23 Dec). They
 * hold no slot and never move.
 */
async function closedJobsWithoutDate(
  client: PoolClient,
  tenantId: string,
  range: Range & { timeZone: string },
): Promise<PmCalendarItem[]> {
  const closed = await pmTicketsClosedBetween(client, tenantId, range);
  const held = await ticketsWithDate(
    client,
    tenantId,
    closed.map((job) => job.ticketId),
  );
  const unsigned = await pmTicketsAwaitingSignature(
    client,
    tenantId,
    closed.map((job) => job.ticketId),
  );
  const codes = new Map(
    (await machinesByIds(client, tenantId, [...new Set(closed.map((job) => job.machineId))])).map(
      (machine) => [machine.id, machine.code],
    ),
  );
  return closed.flatMap((job) => {
    const machineCode = codes.get(job.machineId);
    if (held.has(job.ticketId) || machineCode === undefined) return [];
    return [
      {
        occurrenceId: null,
        stage: 'done' as const,
        planId: null,
        machineId: job.machineId,
        machineCode,
        title: job.title,
        dueOn: job.closedOn,
        scheduledOn: job.closedOn,
        toleranceDays: 1,
        ticketId: job.ticketId,
        status: 'planned' as const,
        movable: false,
        crowded: false,
        suggestedOn: null,
        ...(unsigned.has(job.ticketId) ? { signoffPending: true as const } : {}),
      },
    ];
  });
}

/** A plan's own next due carries the plan's frequency, so the year plan can fill the year from it (ADR 0277). */
function withFrequency(items: PmCalendarItem[], plans: PmCalendarPlan[]): PmCalendarItem[] {
  const days = new Map(plans.map((plan) => [plan.planId + plan.machineId, plan.intervalDays]));
  return items.map((item) => {
    if (item.occurrenceId !== null) return item;
    const intervalDays = days.get(`${item.planId}${item.machineId}`);
    return intervalDays ? { ...item, intervalDays } : item;
  });
}
