import {
  isPmCheck,
  pmNextDue,
  pmToleranceDays,
  type PmDoneBy,
  type PmOccurrenceStage,
} from '@uptimo/shared';
import type {
  PmCalendarDate,
  PmCalendarOptions,
  PmCalendarPlan,
  PmOccurrence,
} from './pm-schedule.js';

// The rounds of a machine's other PM types (ADR 0278): the days a frequency falls on, planned round after round. The
// full PM's calendar is pm-schedule.ts.

/** Monday to Saturday, the platform's default week (R4). */
export const PM_WORKING_DAYS: readonly number[] = [1, 2, 3, 4, 5, 6];
const DAY = 86_400_000;

export const addDays = (day: string, n: number): string =>
  new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
export const dayOfWeek = (day: string): number => new Date(`${day}T00:00:00Z`).getUTCDay();

/** The stages that have ended: they print, but they hold no slot on their day and no machine's next PM. */
export const ENDED_STAGES: ReadonlySet<PmOccurrenceStage> = new Set([
  'done',
  'missed',
  'cancelled',
]);

/** One machine's plan of another PM type (ADR 0278). */
export interface PmTypedCalendarPlan extends PmCalendarPlan {
  typeId: string;
  doneBy: PmDoneBy;
  /** Production agrees each day of this type; without it the day stands as planned. */
  askProduction: boolean;
}
/** The checks of one type on one day: a check is ticked on the spot, so the calendar counts them, never lists them. */
export interface PmDayChecks {
  typeId: string;
  name: string;
  day: string;
  machines: number;
  /** Only on a day behind or today, once ticks are read: how many were done, and how many had a point not OK. */
  done?: number;
  notOk?: number;
}

/** A round that falls on a day off is done the next working day. */
export function pmWorkingDayFrom(
  day: string,
  workingDays: readonly number[] = PM_WORKING_DAYS,
): string {
  let on = day;
  while (!workingDays.includes(dayOfWeek(on))) on = addDays(on, 1);
  return on;
}

/** The days a plan comes round between two days: from its next due day (never before `today`), every interval. */
export function pmRounds(
  first: string,
  intervalDays: number,
  range: { from: string; to: string; today: string; workingDays?: readonly number[] },
): string[] {
  const days = new Set<string>();
  const start = first < range.today ? range.today : first;
  for (let due = start; due <= range.to; due = addDays(due, intervalDays)) {
    const on = pmWorkingDayFrom(due, range.workingDays);
    if (on >= range.from && on <= range.to) days.add(on);
  }
  return [...days];
}

type TypedRange = Pick<PmCalendarOptions, 'from' | 'to' | 'today' | 'timeZone' | 'workingDays'>;

/**
 * The rounds of the other PM types that no stored date holds yet: after the plan's last open date when it has one, else
 * from its next due day. Only a stored date can be moved, so these stay where the frequency puts them.
 */
export function typedOccurrences(
  plans: readonly PmTypedCalendarPlan[],
  dates: readonly PmCalendarDate[],
  range: TypedRange,
): PmOccurrence[] {
  const lastOpen = new Map<string, string>();
  for (const date of dates)
    if (date.typeName && !ENDED_STAGES.has(date.stage))
      if ((lastOpen.get(date.planId) ?? '') < date.plannedOn)
        lastOpen.set(date.planId, date.plannedOn);
  return plans.flatMap((plan) => {
    const { intervalDays } = plan;
    const due = pmNextDue(plan, range.timeZone);
    if (intervalDays === null || due === null || isPmCheck(plan)) return [];
    const held = lastOpen.get(plan.planId);
    const first = held ? addDays(held, intervalDays) : due;
    return pmRounds(first, intervalDays, range).map((day) => ({
      occurrenceId: null,
      stage: null,
      planId: plan.planId,
      machineId: plan.machineId,
      machineCode: plan.machineCode,
      title: plan.title,
      dueOn: day,
      scheduledOn: day,
      toleranceDays: pmToleranceDays(intervalDays),
      ticketId: null,
      status: 'planned' as const,
      movable: false,
      crowded: false,
      suggestedOn: null,
      typeName: plan.title,
      ...(plan.askProduction ? {} : { direct: true as const }),
    }));
  });
}

/** The ticks of one machine's check: the days it was done, and the days a point was not OK. */
export interface PmCheckTicks {
  /** Every day it was ticked in the range, and the last one before it; in any order. */
  days: readonly string[];
  notOk: readonly string[];
}

/** The working days up to today on which the check was still to do, or was done: what the plant can look back on. */
function pastCheckDays(
  plan: PmTypedCalendarPlan,
  ticks: PmCheckTicks,
  range: TypedRange,
): { day: string; done: boolean }[] {
  const working = range.workingDays ?? PM_WORKING_DAYS;
  const start = pmNextDue({ ...plan, lastDoneOn: null }, range.timeZone);
  const last = range.to < range.today ? range.to : range.today;
  const days: { day: string; done: boolean }[] = [];
  for (let day = range.from; day <= last; day = addDays(day, 1)) {
    const done = ticks.days.includes(day);
    const before = ticks.days.filter((one) => one < day).sort();
    const from = before.length > 0 ? addDays(before.at(-1)!, plan.intervalDays!) : start;
    if (done || (from !== null && from <= day && working.includes(dayOfWeek(day))))
      days.push({ day, done });
  }
  return days;
}

type CheckDay = { day: string; done?: boolean };

/** The days one plan's check counts on: every round without the ticks; with them, the days behind and then the rounds. */
function checkDays(
  plan: PmTypedCalendarPlan,
  range: TypedRange,
  ticks: PmCheckTicks | undefined,
): CheckDay[] {
  const due = pmNextDue(plan, range.timeZone);
  if (plan.intervalDays === null || due === null || !isPmCheck(plan)) return [];
  const rounds = pmRounds(due, plan.intervalDays, range).map((day) => ({ day }));
  if (!ticks) return rounds;
  return [...pastCheckDays(plan, ticks, range), ...rounds.filter(({ day }) => day > range.today)];
}

/**
 * How many machines have each check on each day of the range, by day then name. With the ticks, a day behind and today
 * also say how many were done and in how many a point was not OK; the days ahead only count the rounds.
 */
export function pmDayChecks(
  plans: readonly PmTypedCalendarPlan[],
  range: TypedRange,
  ticksOf?: (plan: PmTypedCalendarPlan) => PmCheckTicks,
): PmDayChecks[] {
  const counted = new Map<string, PmDayChecks>();
  for (const plan of plans) {
    const ticks = ticksOf?.(plan);
    for (const { day, done } of checkDays(plan, range, ticks)) {
      const key = `${day} ${plan.typeId}`;
      const count = counted.get(key) ?? { typeId: plan.typeId, name: plan.title, day, machines: 0 };
      counted.set(key, count);
      count.machines += 1;
      if (done === undefined) continue;
      count.done = (count.done ?? 0) + Number(done);
      count.notOk = (count.notOk ?? 0) + Number(ticks!.notOk.includes(day));
    }
  }
  return [...counted.values()].sort(
    (a, b) => a.day.localeCompare(b.day) || a.name.localeCompare(b.name),
  );
}
