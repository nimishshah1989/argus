import { OTHER_PROBLEM, problemGroupOf } from '../analytics/problem-groups.js';
import type { ReportRow } from '../analytics/types.js';
import { plantDay } from '../analytics/plant-day.js';
import {
  basis,
  byId,
  daysBetween,
  groupBy,
  hoursOf,
  inWindow,
  round1,
  analysisFrom,
} from './common.js';
import type { Basis, InsightInput, InsightReport } from './types.js';

/**
 * Insight 3, fixed right the first time. A fix "bounced" when the same machine broke down again for the same fault
 * within 7 (or 30) days of the report. The fault is the failure component when both reports carry one, else the
 * platform's own problem group of the text (`problemGroupOf`); "Other / unclear" never matches, so two vague reports
 * are not called a repeat. PM reports are not fixes.
 *
 * A fix counts in a rate only once its whole window has passed, so last week's fixes do not make the rate look good.
 * Production's disputed sign-offs are listed beside it: the fix production itself refused.
 */
export interface Bounce {
  machineId: string;
  machineCode: string;
  fault: string;
  firstReportId: string;
  firstTicketId: string | null;
  firstDate: string;
  repeatReportId: string;
  repeatTicketId: string | null;
  repeatDate: string;
  days: number;
  repeatDowntimeHours: number;
}

export interface Dispute {
  ticketId: string;
  at: string;
  reason: string;
}

export interface FirstFix {
  basis: Basis;
  fixes7: number;
  bounced7: number;
  /** Share of fixes that held 7 days, 0..1; null with no fix whose window has passed. */
  heldRate7: number | null;
  fixes30: number;
  bounced30: number;
  heldRate30: number | null;
  /** Every 30-day bounce in the window, newest first. */
  bounces: Bounce[];
  /** Machines with the most bounces, worst first. */
  byMachine: { machineId: string; code: string; bounces: number }[];
  disputes: Dispute[];
}

const NEEDED = 20;
const SHORT = 7;
const LONG = 30;

function asReportRow(report: InsightReport): ReportRow {
  return {
    id: report.id,
    ticketId: report.ticketId,
    machineId: report.machineId,
    date: report.date,
    shift: report.shift,
    problem: report.problem,
    correctiveAction: report.correctiveAction,
    downtimeMin: report.downtimeMin,
    responseMin: report.responseMin,
    repairMin: null,
    category: report.category,
    maintCode: report.maintCode,
    spareUsed: report.spareUsed,
    rootCause: null,
    doneBy: [...report.doneBy],
    supportedBy: [],
  };
}

export function faultOf(report: InsightReport): string | null {
  const component = report.failure.component?.trim();
  if (component) return `component:${component.toLowerCase()}`;
  const group = problemGroupOf(asReportRow(report));
  return group === OTHER_PROBLEM ? null : `group:${group}`;
}

/** Same failure component when both reports name one, else the same problem group (the documented fallback). */
function sameFault(a: InsightReport, b: InsightReport): boolean {
  const ca = a.failure.component?.trim().toLowerCase();
  const cb = b.failure.component?.trim().toLowerCase();
  if (ca && cb) return ca === cb;
  const ga = problemGroupOf(asReportRow(a));
  return ga !== OTHER_PROBLEM && ga === problemGroupOf(asReportRow(b));
}

const label = (fault: string): string => fault.slice(fault.indexOf(':') + 1);

export const isFix = (report: InsightReport): boolean =>
  report.maintCode !== 'PM' && report.readings === null;

/** The first later fix of the same fault on the same machine within 30 days, and the days between. */
function repeatOf(
  rows: readonly InsightReport[],
  index: number,
): { repeat: InsightReport; fault: string; gap: number } | null {
  const first = rows[index]!;
  const fault = faultOf(first);
  if (fault === null) return null;
  for (const later of rows.slice(index + 1)) {
    const gap = daysBetween(first.date, later.date) ?? Infinity;
    if (gap > LONG) return null;
    // A second report the same day is a repeat too: `rows` is in date order, so `later` came after `first`.
    if (gap >= 0 && sameFault(first, later)) return { repeat: later, fault, gap };
  }
  return null;
}

interface Tally {
  fixes7: number;
  bounced7: number;
  fixes30: number;
  bounced30: number;
}

function tallyOne(tally: Tally, age: number, gap: number | null): void {
  if (age >= SHORT) {
    tally.fixes7 += 1;
    if (gap !== null && gap <= SHORT) tally.bounced7 += 1;
  }
  if (age >= LONG) {
    tally.fixes30 += 1;
    if (gap !== null) tally.bounced30 += 1;
  }
}

function disputesOf(input: InsightInput, from: string): Dispute[] {
  return input.events
    .filter((e) => e.type === 'handback_dispute')
    .filter((e) => inWindow(plantDay(e.at, input.timeZone), from, input.asOf))
    .map((e) => ({ ticketId: e.ticketId, at: e.at, reason: e.reason ?? '' }))
    .sort((a, b) => b.at.localeCompare(a.at));
}

const heldRate = (n: number, d: number): number | null =>
  d === 0 ? null : round1((1 - n / d) * 1000) / 1000;

export function firstFix(input: InsightInput): FirstFix {
  const from = analysisFrom(input);
  const machines = byId(input.machines);
  const codeOf = (id: string) => machines.get(id)?.code ?? id;
  const fixes = input.reports
    .filter((r) => isFix(r) && inWindow(r.date, from, input.asOf))
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  const bounces: Bounce[] = [];
  const tally: Tally = { fixes7: 0, bounced7: 0, fixes30: 0, bounced30: 0 };
  for (const [machineId, rows] of groupBy(fixes, (r) => r.machineId)) {
    rows.forEach((first, index) => {
      const found = repeatOf(rows, index);
      tallyOne(tally, daysBetween(first.date, input.asOf) ?? 0, found?.gap ?? null);
      if (!found) return;
      bounces.push({
        machineId,
        machineCode: codeOf(machineId),
        fault: label(found.fault),
        firstReportId: first.id,
        firstTicketId: first.ticketId,
        firstDate: first.date,
        repeatReportId: found.repeat.id,
        repeatTicketId: found.repeat.ticketId,
        repeatDate: found.repeat.date,
        days: found.gap,
        repeatDowntimeHours: hoursOf(found.repeat.downtimeMin),
      });
    });
  }
  const counts = new Map<string, number>();
  for (const b of bounces) counts.set(b.machineId, (counts.get(b.machineId) ?? 0) + 1);
  return {
    basis: basis(tally.fixes7, NEEDED, from, input.asOf),
    ...tally,
    heldRate7: heldRate(tally.bounced7, tally.fixes7),
    heldRate30: heldRate(tally.bounced30, tally.fixes30),
    bounces: bounces.sort(
      (a, b) =>
        b.repeatDate.localeCompare(a.repeatDate) || a.machineCode.localeCompare(b.machineCode),
    ),
    byMachine: [...counts]
      .map(([machineId, n]) => ({ machineId, code: codeOf(machineId), bounces: n }))
      .sort((a, b) => b.bounces - a.bounces || a.code.localeCompare(b.code)),
    disputes: disputesOf(input, from),
  };
}
