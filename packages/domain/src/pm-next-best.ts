import { addDays, type PmDayBlock } from '@uptimo/shared';
import { PM_WORKING_DAYS } from './pm-rounds.js';
import { PM_CAP } from './pm-schedule.js';

/**
 * The next-best days for a planned PM whose date production refuses (ADR 0098). The rule is Bhavin's, with three more
 * facts: a day is free when it is a working day after today, the plant is under its daily PM limit, no other PM is
 * planned in the machine's cell, the machine has no other PM within 14 days and is not down, and a maintenance
 * person is free. Each free day costs 10 per day away from the refused date, 3 more on a Saturday and 1 more when it
 * is earlier; the cheapest days inside the plan's tolerance are offered, and three times the tolerance is searched
 * only when none is free. Nothing here reads a clock or a database: the caller supplies the facts of each day.
 */

/** How many days are offered, best first. */
export const PM_NEXT_BEST_COUNT = 3;
/** A machine's planned PMs stay at least this many days apart. */
export const PM_MACHINE_GAP_DAYS = 14;
/** An open breakdown with no expected day keeps its machine off the list for today and this many days. */
export const PM_DOWN_NOW_DAYS = 2;
/** When no day inside the tolerance is free, this many times the tolerance is searched. */
export const PM_WIDE_FACTOR = 3;

const DAY_COST = 10;
const SATURDAY_COST = 3;
const EARLIER_COST = 1;
const SATURDAY = 6;

/** What the caller knows about one day. A day it does not list is not offered. */
export interface PmDayFacts {
  day: string;
  /** The plant's other planned PMs that day. */
  plantPms: number;
  /** Those of them on a machine of the same cell. */
  cellPms: number;
  /** Maintenance people not on another PM and not away on the roster that day. */
  freePeople: number;
}

export interface PmNextBestInput {
  refusedOn: string;
  today: string;
  /** `pmToleranceDays(plan.intervalDays)`. */
  toleranceDays: number;
  days: readonly PmDayFacts[];
  /** The days of the machine's other planned PMs. */
  machinePmDays: readonly string[];
  /** The machine's open breakdowns; `expectedOn` is the day it is expected back, when someone recorded one. */
  openBreakdowns: readonly { expectedOn: string | null }[];
  /** The plant's PMs per day; the platform's one a day when left out. */
  cap?: number;
  workingDays?: readonly number[];
}

export interface PmSuggestion {
  day: string;
  /** Days from the refused date; negative is earlier. */
  shiftDays: number;
  earlier: boolean;
  saturday: boolean;
  /** Further from the refused date than the plan's tolerance. */
  outsideTolerance: boolean;
  cost: number;
  plantPms: number;
  freePeople: number;
}

export type PmNextBest =
  | { found: true; wide: boolean; suggestions: PmSuggestion[] }
  | {
      found: false;
      /** `no_working_day`: no working day after today is in reach. `all_taken`: each one is blocked. */
      reason: 'no_working_day' | 'all_taken';
      blockedBy: Record<PmDayBlock, number>;
    };

const dayOfWeek = (day: string): number => new Date(`${day}T00:00:00Z`).getUTCDay();
const daysApart = (a: string, b: string): number =>
  Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

/** The days the caller has to know about: three times the tolerance either side of the refused date. */
export function pmNextBestWindow(
  refusedOn: string,
  toleranceDays: number,
): { from: string; to: string } {
  const reach = toleranceDays * PM_WIDE_FACTOR;
  return { from: addDays(refusedOn, -reach), to: addDays(refusedOn, reach) };
}

/** The last day an open breakdown is taken to keep its machine down. */
function downThrough(expectedOn: string | null, today: string): string {
  return expectedOn !== null && expectedOn >= today ? expectedOn : addDays(today, PM_DOWN_NOW_DAYS);
}

/** Why this working day is not free, or null when it is: the first of `PM_DAY_BLOCKS` that applies. */
export function pmDayBlock(
  facts: PmDayFacts,
  input: Pick<PmNextBestInput, 'today' | 'machinePmDays' | 'openBreakdowns' | 'cap'>,
): PmDayBlock | null {
  const { day } = facts;
  if (input.openBreakdowns.some((b) => day <= downThrough(b.expectedOn, input.today)))
    return 'machine_down';
  if (input.machinePmDays.some((other) => Math.abs(daysApart(other, day)) < PM_MACHINE_GAP_DAYS))
    return 'machine_pm_near';
  if (facts.cellPms > 0) return 'cell_busy';
  if (facts.plantPms >= (input.cap ?? PM_CAP)) return 'day_full';
  return facts.freePeople < 1 ? 'nobody_free' : null;
}

interface Pass {
  free: PmSuggestion[];
  blockedBy: Record<PmDayBlock, number>;
  workingDays: number;
}

/** Every working day after today within `radius` days of the refused date: the free ones, and why the rest are not. */
function search(input: PmNextBestInput, radius: number): Pass {
  const workingDays = input.workingDays ?? PM_WORKING_DAYS;
  const byDay = new Map(input.days.map((facts) => [facts.day, facts]));
  const pass: Pass = {
    free: [],
    blockedBy: { machine_down: 0, machine_pm_near: 0, cell_busy: 0, day_full: 0, nobody_free: 0 },
    workingDays: 0,
  };
  for (let shift = -radius; shift <= radius; shift += 1) {
    const day = addDays(input.refusedOn, shift);
    const facts = byDay.get(day);
    if (shift === 0 || !facts || day <= input.today) continue;
    const weekday = dayOfWeek(day);
    if (!workingDays.includes(weekday)) continue;
    pass.workingDays += 1;
    const block = pmDayBlock(facts, input);
    if (block) {
      pass.blockedBy[block] += 1;
      continue;
    }
    const saturday = weekday === SATURDAY;
    pass.free.push({
      day,
      shiftDays: shift,
      earlier: shift < 0,
      saturday,
      outsideTolerance: Math.abs(shift) > input.toleranceDays,
      cost:
        Math.abs(shift) * DAY_COST +
        (saturday ? SATURDAY_COST : 0) +
        (shift < 0 ? EARLIER_COST : 0),
      plantPms: facts.plantPms,
      freePeople: facts.freePeople,
    });
  }
  pass.free.sort((a, b) => a.cost - b.cost || a.day.localeCompare(b.day));
  return pass;
}

/**
 * Up to three free days, cheapest first. The days inside the tolerance are tried first; only when none of them is
 * free is the search widened to three times the tolerance, and `wide` says so.
 */
export function pmNextBest(input: PmNextBestInput): PmNextBest {
  const near = search(input, input.toleranceDays);
  if (near.free.length > 0)
    return { found: true, wide: false, suggestions: near.free.slice(0, PM_NEXT_BEST_COUNT) };
  const wide = search(input, input.toleranceDays * PM_WIDE_FACTOR);
  if (wide.free.length > 0)
    return { found: true, wide: true, suggestions: wide.free.slice(0, PM_NEXT_BEST_COUNT) };
  return {
    found: false,
    reason: wide.workingDays === 0 ? 'no_working_day' : 'all_taken',
    blockedBy: wide.blockedBy,
  };
}
