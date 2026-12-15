import { machineDayNumber } from './machine-facts.js';
import { dayNumber } from './plant-date.js';
import { problemGroupOf } from './problem-groups.js';
import { countedIds, effectiveHours, isPm, sourcedReports } from './rows.js';
import type { ComputeInput, Computer } from './types.js';

const round = (value: number, decimals: 0 | 1 | 2): number =>
  Math.round(value * 10 ** decimals) / 10 ** decimals;

/** Days the hero's area covers, and how far back its record looks. */
const TREND_DAYS = 30;
const RECORD_DAYS = 365;
const CLEAN_GAP = 30;
const DAY_MS = 86_400_000;
const isoOfDay = (day: number): string => new Date(day * DAY_MS).toISOString().slice(0, 10);

/** Each machine's breakdown days (plant day numbers): logged rows only, PM left out. */
function breakdownDaysOf(data: ComputeInput['data']): Map<string, number[]> {
  const days = new Map<string, number[]>();
  const logged = countedIds(data);
  for (const row of sourcedReports(data)) {
    if (!logged.has(row.report.id) || isPm(row)) continue;
    const day = dayNumber(row.report.date);
    if (day === null) continue;
    const seen = days.get(row.report.machineId) ?? [];
    seen.push(day);
    days.set(row.report.machineId, seen);
  }
  return days;
}

/**
 * Which of the 365 days up to `asOfDay` a machine was not breakdown-free, from its breakdown days. A past day counts
 * only breakdowns on or before it; the as-of day reads as the headline does (any breakdown less than 30 days before
 * it, later rows included).
 */
function dirtyDays(breakdowns: readonly number[], asOfDay: number): boolean[] {
  const first = asOfDay - RECORD_DAYS + 1;
  const dirty = new Array<boolean>(RECORD_DAYS).fill(false);
  for (const b of breakdowns) {
    if (asOfDay - b < CLEAN_GAP) dirty[RECORD_DAYS - 1] = true;
    for (let d = Math.max(b, first); d < b + CLEAN_GAP && d < asOfDay; d += 1)
      dirty[d - first] = true;
  }
  return dirty;
}

/**
 * The best daily count and the latest day it was reached. Days earlier than 30 days after the plant's first logged
 * breakdown read every machine clean only because nothing was logged yet, so the record looks from there on.
 */
function recordOf(counts: readonly number[], asOfDay: number, firstLogged: number) {
  const first = asOfDay - RECORD_DAYS + 1;
  let record = 0;
  let recordAt = asOfDay;
  counts.forEach((count, i) => {
    const day = first + i;
    if (day < firstLogged + CLEAN_GAP && day < asOfDay) return;
    if (count >= record) {
      record = count;
      recordAt = day;
    }
  });
  return { record, recordDay: isoOfDay(recordAt) };
}

/**
 * Breakdown-free machines (Guide, "Breakdown-free machines"): CNC production machines whose last breakdown was 30
 * or more days before the as-of date (or that have none), out of the production machines in service that day.
 * A machine joins the fleet on its purchase date; PM does not count as a breakdown, NO DT does.
 *
 * Beside the count (catalogue item 1, ADR 0147): `days`, the same count on each of the last 30 plant days, oldest
 * first and ending on the as-of date (so it always ends on `runningClean`), and `record`, the highest daily count
 * in the last 365 days, on `recordDay` (see `dirtyDays` and `recordOf`).
 */
export const breakdownFree: Computer = ({ data, asOf }) => {
  const asOfDay = dayNumber(asOf);
  if (asOfDay === null)
    return {
      value: { runningClean: 0, inService: 0, days: [], record: 0, recordDay: '' },
      drillIds: [],
    };
  const excluded = new Set(data.settings?.excludedMachineIds ?? []);
  const machines = data.machines.filter(
    (machine) => machine.segment === 'CNC' && !excluded.has(machine.id),
  );
  const breakdowns = breakdownDaysOf(data);
  const first = asOfDay - RECORD_DAYS + 1;
  const counts = new Array<number>(RECORD_DAYS).fill(0);
  const clean: string[] = [];
  let inService = 0;
  for (const machine of machines) {
    const joined = machineDayNumber(machine) ?? -Infinity;
    const dirty = dirtyDays(breakdowns.get(machine.id) ?? [], asOfDay);
    dirty.forEach((isDirty, i) => {
      if (joined <= first + i && !isDirty) counts[i] = (counts[i] ?? 0) + 1;
    });
    if (joined > asOfDay) continue;
    inService += 1;
    if (!dirty[RECORD_DAYS - 1]) clean.push(machine.id);
  }
  let firstLogged = asOfDay;
  for (const days of breakdowns.values())
    for (const d of days) firstLogged = Math.min(firstLogged, d);
  return {
    value: {
      runningClean: clean.length,
      inService,
      days: counts.slice(-TREND_DAYS),
      ...recordOf(counts, asOfDay, firstLogged),
    },
    drillIds: clean,
  };
};

interface ProblemTotal {
  problem: string;
  hours: number;
  breakdowns: number;
  tickets: string[];
}

/**
 * Problems costing the most downtime (Guide, "Problems costing the most downtime"): breakdown rows grouped by the
 * platform's problem groups, ranked by downtime hours, the top three with their share and breakdown count. A manual
 * group fix in the plant's settings wins over the text, as it did on the platform.
 */
export const costliestProblems: Computer = ({ data }) => {
  const excluded = new Set(data.settings?.excludedMachineIds ?? []);
  const cnc = new Set(
    data.machines.filter((machine) => machine.segment === 'CNC').map((machine) => machine.id),
  );
  const fixes = data.settings?.problemFixes ?? {};
  const groups = new Map<string, ProblemTotal>();
  const logged = countedIds(data);
  for (const row of sourcedReports(data)) {
    if (!logged.has(row.report.id) || isPm(row)) continue;
    if (!cnc.has(row.report.machineId) || excluded.has(row.report.machineId)) continue;
    const name = problemGroupOf(row.report, fixes);
    const total = groups.get(name) ?? {
      problem: name,
      hours: 0,
      breakdowns: 0,
      tickets: [],
    };
    total.hours += effectiveHours(row.report);
    total.breakdowns += 1;
    total.tickets.push(row.ticket.id);
    groups.set(name, total);
  }
  const all = [...groups.values()];
  const downtime = all.reduce((sum, group) => sum + group.hours, 0);
  const ranked = all.sort((a, b) => b.hours - a.hours).slice(0, 3);
  const rows = ranked.map((group) => ({
    problem: group.problem,
    hours: round(group.hours, 0),
    share: downtime === 0 ? 0 : round((group.hours / downtime) * 100, 2),
    breakdowns: group.breakdowns,
  }));
  return {
    value: { rows, totalHours: round(downtime, 1) },
    drillIds: ranked.flatMap((group) => group.tickets),
  };
};
