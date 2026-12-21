import {
  basis,
  byId,
  closedDay,
  daysBetween,
  groupBy,
  inWindow,
  round1,
  analysisFrom,
  spanDays,
} from './common.js';
import { plantDay } from '../analytics/plant-day.js';
import { isFix } from './first-fix.js';
import type { Basis, InsightInput, InsightReport, InsightTicket } from './types.js';

/**
 * Insight 7, did the PM work. Two checks over every closed PM job from `analysisFrom` on: the app's PM jobs and, in
 * the old history, rows coded PM (the history has no scheduled date, so those count for check 1 only):
 *
 * 1. After-PM breakdowns: the share of PM jobs followed by a breakdown on the same machine within 14 days, against
 *    the share expected by chance from that machine's own breakdown rate (1 − e^(−rate × 14)). Far above chance means
 *    the PM is missing the failure, or causing it.
 * 2. Late PM: machines whose PM is mostly late (closed more than 7 days after its scheduled date) against machines
 *    whose PM is mostly on time, compared by breakdowns per machine per 30 days.
 */
export interface AfterPm {
  pmTicketId: string;
  machineId: string;
  machineCode: string;
  pmDate: string;
  breakdownReportId: string;
  breakdownTicketId: string | null;
  breakdownDate: string;
  days: number;
}

export interface PmGroup {
  machines: number;
  breakdownsPer30Days: number | null;
}

export interface PmEffect {
  basis: Basis;
  pmJobs: number;
  followed: number;
  /** Observed share of PM jobs followed by a breakdown within 14 days, 0..1. */
  observedShare: number | null;
  /** The share expected by chance, 0..1. */
  expectedShare: number | null;
  afterPm: AfterPm[];
  onTime: PmGroup;
  late: PmGroup;
  /** Machines whose PM is mostly late, most breakdowns first. */
  lateMachines: { machineId: string; code: string; latePm: number; pmJobs: number }[];
}

const NEEDED = 20;
/** How long after a PM a breakdown on the same machine counts as following it. The PM figures use it too (ADR 0098). */
export const AFTER_PM_DAYS = 14;
const LATE_DAYS = 7;
const MOSTLY = 0.5;

/** A PM is judged once its whole after-window is behind it: before that "no breakdown followed" is not known. */
export function afterPmJudged(pmDay: string, asOf: string): boolean {
  return (daysBetween(pmDay, asOf) ?? 0) >= AFTER_PM_DAYS;
}

/** Days from a PM to a breakdown that follows it: the day after to the last day of the window, else null. */
export function afterPmGap(pmDay: string, breakdownDay: string): number | null {
  const gap = daysBetween(pmDay, breakdownDay);
  return gap !== null && gap >= 1 && gap <= AFTER_PM_DAYS ? gap : null;
}

interface PmJob {
  /** The PM ticket (an old PM row's ticket). */
  id: string;
  machineId: string;
  day: string;
  scheduledOn: string | null;
}

interface MachineRow {
  machineId: string;
  late: number;
  jobs: number;
  breakdowns: number;
}

function afterPmChecks(
  jobs: readonly PmJob[],
  fixes: ReadonlyMap<string, InsightReport[]>,
  input: InsightInput,
  span: { days: number; codeOf: (id: string) => string },
): { afterPm: AfterPm[]; judged: number; expected: number } {
  const afterPm: AfterPm[] = [];
  let judged = 0;
  let expected = 0;
  for (const { id, machineId, day } of jobs) {
    if (!afterPmJudged(day, input.asOf)) continue;
    judged += 1;
    const own = fixes.get(machineId) ?? [];
    expected += 1 - Math.exp(-(own.length / span.days) * AFTER_PM_DAYS);
    const next = own
      .flatMap((r) => {
        const gap = afterPmGap(day, r.date);
        return gap === null ? [] : [{ r, gap }];
      })
      .sort((a, b) => a.gap - b.gap)[0];
    if (!next) continue;
    afterPm.push({
      pmTicketId: id,
      machineId,
      machineCode: span.codeOf(machineId),
      pmDate: day,
      breakdownReportId: next.r.id,
      breakdownTicketId: next.r.ticketId,
      breakdownDate: next.r.date,
      days: next.gap,
    });
  }
  return { afterPm, judged, expected };
}

function groupOf(rows: readonly MachineRow[], days: number): PmGroup {
  if (rows.length === 0) return { machines: 0, breakdownsPer30Days: null };
  const perDay = rows.reduce((s, r) => s + r.breakdowns, 0) / rows.length / days;
  return { machines: rows.length, breakdownsPer30Days: round1(perDay * 30 * 100) / 100 };
}

function machineRows(
  jobs: readonly PmJob[],
  fixes: ReadonlyMap<string, InsightReport[]>,
): MachineRow[] {
  return [...groupBy(jobs, (j) => j.machineId)].map(([machineId, own]) => ({
    machineId,
    late: own.filter(
      (j) => j.scheduledOn !== null && (daysBetween(j.scheduledOn, j.day) ?? 0) > LATE_DAYS,
    ).length,
    jobs: own.length,
    breakdowns: fixes.get(machineId)?.length ?? 0,
  }));
}

/** A PM job's due date: its expected date, else the day it was raised (as the PM scheduler treats it). */
const scheduledDay = (t: InsightTicket, timeZone: string): string =>
  t.scheduledOn ?? plantDay(t.reportedAt, timeZone);

/** The app's closed PM jobs, then the old history's PM-coded rows that are not one of them. */
function pmJobs(input: InsightInput, from: string): PmJob[] {
  const appJobs = new Set<string>();
  const jobs = input.tickets.flatMap((t: InsightTicket): PmJob[] => {
    if (t.raisedChannel !== 'pm' || t.status !== 'closed' || t.machineId === null) return [];
    appJobs.add(t.id);
    const day = closedDay(t, input.timeZone);
    return day !== null && inWindow(day, from, input.asOf)
      ? [{ id: t.id, machineId: t.machineId, day, scheduledOn: scheduledDay(t, input.timeZone) }]
      : [];
  });
  for (const r of input.reports) {
    if (r.maintCode !== 'PM' || r.readings !== null || !inWindow(r.date, from, input.asOf))
      continue;
    if (r.ticketId !== null && appJobs.has(r.ticketId)) continue;
    jobs.push({ id: r.ticketId ?? r.id, machineId: r.machineId, day: r.date, scheduledOn: null });
  }
  return jobs;
}

export function pmEffect(input: InsightInput): PmEffect {
  const from = analysisFrom(input);
  const days = spanDays(from, input.asOf);
  const machines = byId(input.machines);
  const codeOf = (id: string) => machines.get(id)?.code ?? id;
  const jobs = pmJobs(input, from);
  const fixes = groupBy(
    input.reports.filter((r) => isFix(r) && inWindow(r.date, from, input.asOf)),
    (r) => r.machineId,
  );
  const { afterPm, judged, expected } = afterPmChecks(jobs, fixes, input, { days, codeOf });
  const share = (n: number) => (judged === 0 ? null : round1((n / judged) * 1000) / 1000);
  const rows = machineRows(
    jobs.filter((j) => j.scheduledOn !== null),
    fixes,
  );
  const lateRows = rows.filter((r) => r.late / r.jobs > MOSTLY);
  return {
    basis: basis(judged, NEEDED, from, input.asOf),
    pmJobs: judged,
    followed: afterPm.length,
    observedShare: share(afterPm.length),
    expectedShare: share(expected),
    afterPm: afterPm.sort((a, b) => b.pmDate.localeCompare(a.pmDate)),
    onTime: groupOf(
      rows.filter((r) => r.late / r.jobs <= MOSTLY),
      days,
    ),
    late: groupOf(lateRows, days),
    lateMachines: lateRows
      .sort((a, b) => b.breakdowns - a.breakdowns || b.late - a.late)
      .map((r) => ({
        machineId: r.machineId,
        code: codeOf(r.machineId),
        latePm: r.late,
        pmJobs: r.jobs,
      })),
  };
}
