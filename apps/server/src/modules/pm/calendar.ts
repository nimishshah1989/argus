import type { PoolClient } from 'pg';
import {
  pmCalendar,
  type PmCalendarDate,
  type PmCalendarPlan,
  type PmCalendarTicket,
} from '@uptimo/domain';
import { addDays, type PmCalendarItem, type PmCalendarReply } from '@uptimo/shared';
import { tenantInfo } from '../identity/index.js';
import { machinesByIds, pmPlansForScheduling } from '../plant/index.js';
import {
  openBreakdownByMachine,
  pmTicketsAwaitingSignature,
  pmTicketsClosedBetween,
  pmTicketsForCalendar,
} from '../tickets/index.js';
import {
  listOccurrences,
  machinesWithOpenOccurrence,
  ticketsWithDate,
} from './repo/occurrences.js';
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
  const calendar = pmCalendar(plans, tickets, { ...range, today, timeZone }, dates);
  const closed = await closedJobsWithoutDate(client, tenantId, { ...range, timeZone });
  const items = await withMachineDown(client, tenantId, [...calendar.items, ...closed], today);
  return { from: range.from, to: range.to, today, cap: calendar.cap, items };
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

/** No PM is done: done and cancelled dates never show as held up. */
const ENDED = new Set(['done', 'cancelled']);

/**
 * A PM that is due (its allowed window has opened) or late, on a machine with an open breakdown, carries that
 * breakdown: the calendar shows it as "machine down" (Nimish 23 Dec). A PM still far off is left alone.
 */
async function withMachineDown(
  client: PoolClient,
  tenantId: string,
  items: PmCalendarItem[],
  today: string,
): Promise<PmCalendarItem[]> {
  const due = (item: PmCalendarItem): boolean =>
    !(item.stage !== null && ENDED.has(item.stage)) &&
    addDays(item.scheduledOn, -item.toleranceDays) <= today;
  const down = await openBreakdownByMachine(
    client,
    tenantId,
    items.filter(due).map((item) => item.machineId),
  );
  return items.map((item) => {
    const breakdown = due(item) ? down.get(item.machineId) : undefined;
    return breakdown ? { ...item, machineDown: breakdown } : item;
  });
}
