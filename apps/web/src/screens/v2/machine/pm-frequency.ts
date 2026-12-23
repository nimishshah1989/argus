import type { PmOccurrenceReply, PmPlanReply } from '@uptimo/shared';
import { addDays } from './upkeep-records.js';

/**
 * How often a machine has its PM, as the old platform's machine card offered it (Bhaven's review PM27), and the next
 * dates that follow from it. Pure: the machine page hands in the plan and its dates. The plan keeps whole days
 * (`pm_plan.interval_days`), so a month is 30 days (the plant's own "Quarterly, every 90 d") and twice a week is every
 * 3 days and a half, kept as 3. A plan loaded from the plant's file a day or two off a step (91, 182) still reads as
 * that step.
 */
export const FREQUENCIES = [
  { key: 'twiceWeek', days: 3 },
  { key: 'week', days: 7 },
  { key: 'twoWeeks', days: 14 },
  { key: 'month', days: 30 },
  { key: 'twoMonths', days: 60 },
  { key: 'threeMonths', days: 90 },
  { key: 'fourMonths', days: 120 },
  { key: 'sixMonths', days: 180 },
  { key: 'year', days: 365 },
] as const;

export type FrequencyKey = (typeof FREQUENCIES)[number]['key'] | 'default' | 'custom';

/** The choice a number of days stands for; a number none of the old options gives is "custom". */
export function frequencyOf(days: number | null, defaultDays: number | null): FrequencyKey {
  if (days === null) return defaultDays === null ? 'custom' : 'default';
  const exact = FREQUENCIES.find((f) => f.days === days);
  if (exact) return exact.key;
  // only the steps of a month or more have a loose day either side; a week is a week
  return FREQUENCIES.find((f) => f.days >= 30 && Math.abs(f.days - days) <= 2)?.key ?? 'custom';
}

/** The days a choice means: the category's own plan for "default", the typed number for "custom". */
export function daysOf(
  key: FrequencyKey,
  custom: number | null,
  defaultDays: number | null,
): number | null {
  if (key === 'default') return defaultDays;
  if (key === 'custom')
    return custom !== null && Number.isInteger(custom) && custom > 0 ? custom : null;
  return FREQUENCIES.find((f) => f.key === key)?.days ?? null;
}

/** The machine's own active plan, and the category plan it would fall back to. */
export function plansOf(
  plans: readonly PmPlanReply[],
  machineId: string,
  category: string,
): { own: PmPlanReply | null; fallback: PmPlanReply | null } {
  const active = plans.filter((plan) => plan.active);
  return {
    own: active.find((plan) => plan.machineId === machineId) ?? null,
    fallback:
      active.find(
        (plan) =>
          plan.machineId === null && (plan.category ?? '').toLowerCase() === category.toLowerCase(),
      ) ?? null,
  };
}

/** Every date still to be done, whoever is on it or working it (23 Dec check: a locked date with people was skipped). */
const OPEN: ReadonlySet<string> = new Set([
  'proposed',
  'notified',
  'confirmed',
  'locked',
  'assigned',
  'in_progress',
]);

/** A plant day's weekday, Sunday 0; the plant works Monday to Saturday. */
const weekday = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay();
const workday = (day: string) => (weekday(day) === 0 ? addDays(day, 1) : day);

/**
 * The next PM dates the frequency gives, after today and up to a year ahead: counted on from the last PM done or the
 * last date already planned, whichever is later, and moved off a Sunday. A day within half a step of a date already
 * planned is that date, so it is not offered twice. At most `limit` dates.
 */
export function suggestDates(input: {
  intervalDays: number;
  today: string;
  lastDoneOn: string | null;
  dates: readonly Pick<PmOccurrenceReply, 'plannedOn' | 'doneOn' | 'stage'>[];
  limit?: number;
}): string[] {
  const { intervalDays, today, dates } = input;
  const done = [input.lastDoneOn, ...dates.map((d) => d.doneOn)].filter((d): d is string => !!d);
  const open = dates.filter((d) => OPEN.has(d.stage)).map((d) => d.plannedOn);
  const from = [...done, ...open].sort().at(-1) ?? today;
  const horizon = addDays(today, 365);
  const half = Math.floor(intervalDays / 2);
  const near = (day: string) =>
    open.some((o) => Math.abs(Date.parse(o) - Date.parse(day)) <= half * 86_400_000);
  const out: string[] = [];
  for (
    let step = addDays(from, intervalDays);
    step <= horizon;
    step = addDays(step, intervalDays)
  ) {
    const day = workday(step);
    if (day > today && day <= horizon && !near(day)) out.push(day);
    if (out.length >= (input.limit ?? 6)) break;
  }
  return out;
}
