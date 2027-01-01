import type { MonthOn, Repeat, RepeatingRule } from '@uptimo/shared/plant-tasks';

/**
 * The calendar repeat of a plant task (ADR 0450), on plant days written `YYYY-MM-DD`. Pure: no clock, no zone. A day
 * is an occurrence when it is on or after the start, matches the rule, is not taken out, and the series has not ended.
 * A day taken out still uses up one of a "after N times" count, as a calendar does.
 */

const DAY_MS = 86_400_000;
/** The furthest a list of days looks ahead or back, so a bad range can never loop for ever. */
export const MAX_SPAN_DAYS = 5 * 366;

const toMs = (d: string): number => Date.parse(`${d}T00:00:00Z`);
const fromMs = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

export const addDays = (d: string, n: number): string => fromMs(toMs(d) + n * DAY_MS);
export const daysBetween = (a: string, b: string): number =>
  Math.round((toMs(b) - toMs(a)) / DAY_MS);

/** ISO weekday: Monday 1 ... Sunday 7. */
export function isoWeekday(d: string): number {
  const w = new Date(toMs(d)).getUTCDay();
  return w === 0 ? 7 : w;
}

const parts = (d: string): { y: number; m: number; dd: number } => ({
  y: Number(d.slice(0, 4)),
  m: Number(d.slice(5, 7)),
  dd: Number(d.slice(8, 10)),
});

const lastDayOfMonth = (y: number, m: number): number => new Date(Date.UTC(y, m, 0)).getUTCDate();

function matchesMonthOn(on: MonthOn, d: string): boolean {
  const { y, m, dd } = parts(d);
  const last = lastDayOfMonth(y, m);
  if ('day' in on) return dd === Math.min(on.day, last);
  if (isoWeekday(d) !== on.weekday) return false;
  if (on.nth === -1) return dd + 7 > last;
  return Math.ceil(dd / 7) === on.nth;
}

/** Whether the rule's shape (ignoring its end and its taken-out days) falls on this day. */
function matchesShape(rule: RepeatingRule, startsOn: string, d: string): boolean {
  if (rule.every === 'day') return daysBetween(startsOn, d) % rule.interval === 0;
  if (rule.every === 'week') {
    if (!rule.days.includes(isoWeekday(d))) return false;
    const mondayOf = (x: string): string => addDays(x, 1 - isoWeekday(x));
    return (daysBetween(mondayOf(startsOn), mondayOf(d)) / 7) % rule.interval === 0;
  }
  const a = parts(startsOn);
  const b = parts(d);
  const months = (b.y - a.y) * 12 + (b.m - a.m);
  return months % rule.interval === 0 && matchesMonthOn(rule.on, d);
}

/** The last day the rule may reach by its `until`, or the window's end when it has none. */
function lastDay(rule: RepeatingRule, to: string): string {
  return 'until' in rule.ends && rule.ends.until < to ? rule.ends.until : to;
}

/**
 * Every occurrence from `from` to `to` (both days included), oldest first. A count end is counted from the start, so
 * the walk begins at the start whenever the rule ends after so many times.
 */
export function occurrences(
  repeat: Repeat,
  startsOn: string,
  range: { from: string; to: string },
): string[] {
  if (repeat.every === 'none') {
    return startsOn >= range.from && startsOn <= range.to ? [startsOn] : [];
  }
  const counted = 'count' in repeat.ends;
  const walkFrom = counted || range.from < startsOn ? startsOn : range.from;
  const matched = walk(repeat, startsOn, walkFrom, lastDay(repeat, range.to));
  const except = new Set(repeat.except ?? []);
  return matched.filter((d) => d >= range.from && !except.has(d));
}

/** The days the rule's shape falls on from one day to another, cut at its count. */
function walk(rule: RepeatingRule, startsOn: string, from: string, to: string): string[] {
  const limit = 'count' in rule.ends ? rule.ends.count : Infinity;
  const out: string[] = [];
  for (
    let d = from, i = 0;
    d <= to && i <= MAX_SPAN_DAYS * 4 && out.length < limit;
    d = addDays(d, 1), i += 1
  ) {
    if (matchesShape(rule, startsOn, d)) out.push(d);
  }
  return out;
}

/** Whether this one day is an occurrence. */
export function occursOn(repeat: Repeat, startsOn: string, d: string): boolean {
  return occurrences(repeat, startsOn, { from: d, to: d }).length === 1;
}

/** The first occurrence on or after a day, within five years; null when the series has ended. */
export function nextOccurrence(repeat: Repeat, startsOn: string, onOrAfter: string): string | null {
  return (
    occurrences(repeat, startsOn, { from: onOrAfter, to: addDays(onOrAfter, MAX_SPAN_DAYS) })[0] ??
    null
  );
}

/** The same rule with one more day taken out ("this one only"). */
export function withoutDay(repeat: Repeat, d: string): Repeat {
  if (repeat.every === 'none') return repeat;
  const except = [...new Set([...(repeat.except ?? []), d])].sort();
  return { ...repeat, except };
}

/**
 * "This and all future ones" splits a series at a day: the old series ends the day before, and the new one starts on
 * the day. A count end is shared out, so the two together still happen as many times as the one did.
 */
export function splitAt(
  repeat: RepeatingRule,
  startsOn: string,
  d: string,
): { before: RepeatingRule; afterEnds: RepeatingRule['ends'] } {
  const until = addDays(d, -1);
  const before: RepeatingRule = { ...repeat, ends: { until } };
  if (!('count' in repeat.ends)) return { before, afterEnds: repeat.ends };
  const used = occurrences({ ...repeat, except: [] }, startsOn, {
    from: startsOn,
    to: until,
  }).length;
  const left = Math.max(1, repeat.ends.count - used);
  return { before, afterEnds: { count: left } };
}

/** Whether a series has no occurrence left on or after a day. */
export function endedBy(repeat: Repeat, startsOn: string, d: string): boolean {
  return nextOccurrence(repeat, startsOn, d) === null;
}
