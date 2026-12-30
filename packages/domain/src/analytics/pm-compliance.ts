import {
  MAX_DRILL_IDS,
  PM_OCCURRENCE_OPEN_STATES,
  addDays,
  isPlannedChannel,
  pmNextDue,
  pmToleranceDays,
} from '@uptimo/shared';
import { effectivePmPlan } from '../pm-schedule.js';
import { yearToDate } from './availability.js';
import { plantDay } from './plant-day.js';
import type {
  Computer,
  EngineData,
  FigureValue,
  PmDateRow,
  PmPlanRow,
  TicketRow,
} from './types.js';

/**
 * The two compliance definitions of ticket 50 (R6/R7/R8), computed once for the whole product.
 *
 * **PM compliance** is PM work orders closed inside their scheduled date's tolerance, divided by the PM work orders
 * judged (closed, or past the tolerance). **Schedule compliance** is planned work orders (PM or inspection) closed by
 * the Sunday of their scheduled Monday–Sunday week, divided by the planned work orders judged (closed, or past the
 * week). Both read the work order's own scheduled date — `task_expected_on`, else the plant day of `reported_at` —
 * because 49 stores one plan per machine and keeps no visit history to reconstruct a schedule from. A figure that
 * measured PM compliance against the close's week, or schedule compliance against the tolerance, would pass one row
 * of the fixture and miss the point: B1 is a PM early miss and a schedule hit, A1 the reverse, G1 PM-pending while
 * its week has already ended. Percentages are one-decimal numbers or `null` with no denominator; counts are exact.
 *
 * ADR 0148: a plant's planned PM dates (`pm_occurrence`) are now the schedule. Each date is judged by its own planned
 * day and the day it was done: a done date by that day, a missed date as overdue, a date still open as pending until
 * its tolerance has passed. A cancelled date is a change of plan, not a visit, so it is not judged. A PM job a date
 * holds is judged through its date, never twice; a PM job no date holds (history from before ADR 0095) keeps the
 * ticket rule above.
 */

/** One PM work order's outcome (R6). Only the first five are judged; `pending` is still inside its tolerance. */
export type PmOutcome = 'onTime' | 'early' | 'late' | 'overdue' | 'cancelled' | 'pending';

/** One planned work order's outcome (R7). `pending` is still inside its scheduled week. */
export type ScheduleOutcome = 'done' | 'missed' | 'pending';

export interface PmComplianceCounts {
  eligible: number;
  onTime: number;
  early: number;
  late: number;
  overdue: number;
  cancelled: number;
  pending: number;
  pct: number | null;
}

export interface ScheduleComplianceCounts {
  eligible: number;
  done: number;
  missed: number;
  pending: number;
  pct: number | null;
}

/** What the `pm-compliance` figure carries: the window, the eight PM counts and the four schedule counts. */
export interface PmComplianceValue {
  from: string;
  to: string;
  pm: PmComplianceCounts;
  schedule: ScheduleComplianceCounts;
}

export interface PmComplianceOptions {
  /** First scheduled plant day in the window, inclusive. */
  from: string;
  /** Last scheduled plant day in the window, inclusive. */
  to: string;
  /** The plant day every close is judged against; a close after it has not happened yet. */
  asOf: string;
}

export interface PmComplianceResult {
  value: PmComplianceValue;
  /** The work orders behind the window's visits, in scheduled order, capped at 200. */
  drillIds: string[];
}

const PM_CHANNEL = 'pm';
/** The platform's own move window, and the window of a ticket whose plan is gone (R4/R6). */
const DEFAULT_TOLERANCE = 15;

/** One planned visit of the window (a PM date, or a work order no date holds) with both outcomes, before they are summed. */
export interface JudgedRow {
  machineId: string | null;
  /** The work order behind the visit, when there is one: what the drill opens. */
  ticketId: string | null;
  scheduledOn: string;
  /** The plant day the visit was done, when it was done by `asOf`. */
  doneOn: string | null;
  pm: PmOutcome | null;
  schedule: ScheduleOutcome;
  /** Orders visits of one day: the work order's ref, else the date's id. */
  sortKey: string;
}

/** The scheduled date of a work order: its `task_expected_on`, else the plant day it was reported (R6). */
const scheduledOnOf = (ticket: TicketRow, timeZone: string): string =>
  ticket.scheduledOn ?? plantDay(ticket.reportedAt, timeZone);

/** The plant day a ticket was closed on, or null when it was not closed by `asOf` (a later close has not happened). */
function closedByOf(ticket: TicketRow, timeZone: string, asOf: string): string | null {
  if (ticket.status !== 'closed' || ticket.closedAt === null) return null;
  const day = plantDay(ticket.closedAt, timeZone);
  return day <= asOf ? day : null;
}

/** The Sunday of the Monday–Sunday week holding `day`: the end of the week the work was planned for (R7). */
function weekEndOf(day: string): string {
  const dayOfWeek = new Date(`${day}T00:00:00Z`).getUTCDay();
  return addDays(day, (7 - dayOfWeek) % 7);
}

/** R6's outcome: a close inside the window is on time, before it early, after it late; else overdue or cancelled. */
export function pmOutcomeOf(input: {
  status: TicketRow['status'];
  scheduledOn: string;
  closeDay: string | null;
  toleranceDays: number;
  asOf: string;
}): PmOutcome {
  const { status, scheduledOn, closeDay, toleranceDays, asOf } = input;
  const lastDay = addDays(scheduledOn, toleranceDays);
  if (closeDay !== null) {
    if (closeDay < addDays(scheduledOn, -toleranceDays)) return 'early';
    return closeDay > lastDay ? 'late' : 'onTime';
  }
  if (lastDay >= asOf) return 'pending';
  return status === 'cancelled' ? 'cancelled' : 'overdue';
}

/** R7's outcome: done by the week's Sunday counts; otherwise a missed week once it has ended, else pending. */
export function scheduleOutcomeOf(input: {
  scheduledOn: string;
  closeDay: string | null;
  asOf: string;
}): ScheduleOutcome {
  const { scheduledOn, closeDay, asOf } = input;
  const weekEnd = weekEndOf(scheduledOn);
  if (closeDay !== null && closeDay <= weekEnd) return 'done';
  return weekEnd < asOf ? 'missed' : 'pending';
}

/** The tolerance of each machine's effective plan (R4): the machine's own plan first, else its category's. */
function toleranceByMachine(data: EngineData): Map<string, number> {
  const plans: readonly PmPlanRow[] = data.pmPlans ?? [];
  const tolerances = new Map<string, number>();
  for (const machine of data.machines) {
    const plan = effectivePmPlan(plans, machine);
    tolerances.set(machine.id, pmToleranceDays(plan?.intervalDays ?? null));
  }
  return tolerances;
}

/** The tolerance of each plan, by id (R4): what a planned PM date is judged against. */
function toleranceByPlan(data: EngineData): Map<string, number> {
  return new Map((data.pmPlans ?? []).map((plan) => [plan.id, pmToleranceDays(plan.intervalDays)]));
}

/** A planned PM date's outcome (ADR 0148): done by its day; missed is overdue; still open is pending, then overdue. */
function judgeDate(date: PmDateRow, toleranceDays: number, asOf: string): JudgedRow | null {
  if (date.state === 'cancelled') return null;
  const doneOn =
    date.state === 'done' && date.doneOn !== null && date.doneOn <= asOf ? date.doneOn : null;
  const pm =
    date.state === 'missed'
      ? 'overdue'
      : pmOutcomeOf({
          status: doneOn === null ? 'open' : 'closed',
          scheduledOn: date.plannedOn,
          closeDay: doneOn,
          toleranceDays,
          asOf,
        });
  return {
    machineId: date.machineId,
    ticketId: date.ticketId,
    scheduledOn: date.plannedOn,
    doneOn,
    pm,
    schedule: scheduleOutcomeOf({ scheduledOn: date.plannedOn, closeDay: doneOn, asOf }),
    sortKey: date.id,
  };
}

/** A planned work order no date holds (ticket 50 R6/R7), when it is scheduled inside the window. */
function judgeTicket(
  ticket: TicketRow,
  timeZone: string,
  tolerances: ReadonlyMap<string, number>,
  options: PmComplianceOptions,
): JudgedRow | null {
  const { from, to, asOf } = options;
  const scheduledOn = scheduledOnOf(ticket, timeZone);
  if (scheduledOn < from || scheduledOn > to) return null;
  const closeDay = closedByOf(ticket, timeZone, asOf);
  const toleranceDays =
    (ticket.machineId === null ? undefined : tolerances.get(ticket.machineId)) ?? DEFAULT_TOLERANCE;
  return {
    machineId: ticket.machineId,
    ticketId: ticket.id,
    scheduledOn,
    doneOn: closeDay,
    pm:
      ticket.raisedChannel === PM_CHANNEL
        ? pmOutcomeOf({ status: ticket.status, scheduledOn, closeDay, toleranceDays, asOf })
        : null,
    schedule: scheduleOutcomeOf({ scheduledOn, closeDay, asOf }),
    sortKey: ticket.ref,
  };
}

/**
 * The visits the two definitions read: the plant's planned PM dates, and every planned-channel work order (PM or
 * inspection) no date holds, scheduled inside the window.
 */
export function judgedInWindow(data: EngineData, options: PmComplianceOptions): JudgedRow[] {
  const { from, to, asOf } = options;
  const dates = data.pmDates ?? [];
  const planTolerance = toleranceByPlan(data);
  const held = new Set([
    ...dates.flatMap((date) => (date.ticketId ? [date.ticketId] : [])),
    ...(data.otherPmTickets ?? []),
  ]);
  const judged: JudgedRow[] = [];
  for (const date of dates) {
    if (date.plannedOn < from || date.plannedOn > to) continue;
    const row = judgeDate(date, planTolerance.get(date.planId) ?? DEFAULT_TOLERANCE, asOf);
    if (row) judged.push(row);
  }
  const tolerances = toleranceByMachine(data);
  for (const ticket of data.tickets) {
    if (!isPlannedChannel(ticket.raisedChannel) || held.has(ticket.id)) continue;
    const row = judgeTicket(ticket, data.timeZone, tolerances, options);
    if (row) judged.push(row);
  }
  judged.push(...judgeUndated(data, options));
  return judged.sort(
    (left, right) =>
      left.scheduledOn.localeCompare(right.scheduledOn) ||
      left.sortKey.localeCompare(right.sortKey),
  );
}

const OPEN_DATE: ReadonlySet<string> = new Set(PM_OCCURRENCE_OPEN_STATES);

/**
 * A machine with no open PM date and no open PM job is planned by its plan's own next due, as the PM calendar prints it
 * ("Planned, late" once its tolerance has passed). Judged here too, or a PM the plan said was due and nobody put on a
 * date or raised would never count: the calendar showed late jobs beside 100 % (30 Dec check). Only the next due is
 * judged, the one visit the calendar shows; a visit with no work order has no row to drill.
 */
function judgeUndated(data: EngineData, options: PmComplianceOptions): JudgedRow[] {
  const { from, to, asOf } = options;
  const dated = new Set(
    (data.pmDates ?? []).filter((date) => OPEN_DATE.has(date.state)).map((date) => date.machineId),
  );
  const raised = new Set(
    data.tickets
      .filter(
        (ticket) =>
          ticket.raisedChannel === PM_CHANNEL &&
          ticket.machineId !== null &&
          ticket.status !== 'closed' &&
          ticket.status !== 'cancelled',
      )
      .map((ticket) => ticket.machineId),
  );
  const plans: readonly PmPlanRow[] = data.pmPlans ?? [];
  const rows: JudgedRow[] = [];
  for (const machine of data.machines) {
    if (dated.has(machine.id) || raised.has(machine.id)) continue;
    const plan = effectivePmPlan(plans, machine);
    if (plan === null) continue;
    const scheduledOn = pmNextDue(plan, data.timeZone);
    if (scheduledOn === null || scheduledOn < from || scheduledOn > to) continue;
    rows.push({
      machineId: machine.id,
      ticketId: null,
      scheduledOn,
      doneOn: null,
      pm: pmOutcomeOf({
        status: 'open',
        scheduledOn,
        closeDay: null,
        toleranceDays: pmToleranceDays(plan.intervalDays),
        asOf,
      }),
      schedule: scheduleOutcomeOf({ scheduledOn, closeDay: null, asOf }),
      sortKey: `plan:${machine.id}`,
    });
  }
  return rows;
}

/** One decimal, the plan's rounding (R16): 2 of 8 is 25.0, 3 of 11 is 27.3; no denominator is null, never 0. */
export function pctOf(success: number, eligible: number): number | null {
  return eligible === 0 ? null : Math.round((1000 * success) / eligible) / 10;
}

/** Both figures over a window, with the planned work orders behind them (R8). Nothing is written on a read. */
export function computePmCompliance(
  data: EngineData,
  options: PmComplianceOptions,
): PmComplianceResult {
  const judged = judgedInWindow(data, options);
  const pm: PmComplianceCounts = {
    eligible: 0,
    onTime: 0,
    early: 0,
    late: 0,
    overdue: 0,
    cancelled: 0,
    pending: 0,
    pct: null,
  };
  const schedule: ScheduleComplianceCounts = {
    eligible: 0,
    done: 0,
    missed: 0,
    pending: 0,
    pct: null,
  };
  for (const row of judged) {
    if (row.pm !== null) {
      pm[row.pm] += 1;
      if (row.pm !== 'pending') pm.eligible += 1;
    }
    if (row.schedule !== 'pending') schedule.eligible += 1;
    schedule[row.schedule] += 1;
  }
  pm.pct = pctOf(pm.onTime, pm.eligible);
  schedule.pct = pctOf(schedule.done, schedule.eligible);
  return {
    value: { from: options.from, to: options.to, pm, schedule },
    // Only a visit with a work order has a row to open; a date never started has none (the figure is `mixed`).
    drillIds: judged
      .flatMap((row) => (row.ticketId === null ? [] : [row.ticketId]))
      .slice(0, MAX_DRILL_IDS),
  };
}

/**
 * The `pm-calendar` screen's figure (owner 50): the run's span when it names one, else the calendar year of the run's
 * as-of day up to that day. 53 freezes the month-end row by calling `computePmCompliance` with its own window;
 * nothing here reads the clock.
 */
export const pmComplianceFigure: Computer = ({ data, asOf }) => {
  const { from, to } = data.period ?? yearToDate(asOf);
  const result = computePmCompliance(data, { from, to, asOf });
  return { value: result.value as unknown as FigureValue, drillIds: result.drillIds };
};
