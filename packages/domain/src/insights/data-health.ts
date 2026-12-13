import {
  basis,
  closedLiveBreakdowns,
  round1,
  WINDOW_DAYS,
  windowStart,
  closedDay,
  inWindow,
} from './common.js';
import type { Basis, InsightInput } from './types.js';

/**
 * Insight 13, data health: how much of what the other insights need is actually filled in on live tickets. Insights
 * 1, 2, 8 and 9 are only as good as these fields, so the share missing is shown beside them and raised to the inbox
 * when a fifth or more is missing.
 */
export interface Gap {
  key: 'failure-codes' | 'wait-reason' | 'report' | 'pm-readings';
  label: string;
  /** Rows that should carry the field. */
  rows: number;
  missing: number;
  /** Share missing, 0..1; null with no rows. */
  share: number | null;
  ticketIds: string[];
}

export interface DataHealth {
  basis: Basis;
  gaps: Gap[];
}

const NEEDED = 10;
export const GAP_SHARE = 0.2;

/** `missing` holds one ticket id per missing row, so a ticket with two blank pauses counts twice. */
const gapOf = (key: Gap['key'], label: string, rows: number, missing: readonly string[]): Gap => ({
  key,
  label,
  rows,
  missing: missing.length,
  share: rows === 0 ? null : round1((missing.length / rows) * 1000) / 1000,
  ticketIds: [...new Set(missing)],
});

export function dataHealth(input: InsightInput): DataHealth {
  const from = windowStart(input.asOf, WINDOW_DAYS.live);
  const tickets = closedLiveBreakdowns(input, from);
  const reportOf = new Map(input.reports.map((r) => [r.ticketId, r]));
  const reported = tickets.filter((t) => reportOf.has(t.id));
  const noReport = tickets.filter((t) => !reportOf.has(t.id)).map((t) => t.id);
  const noCodes = reported
    .filter((t) => {
      const f = reportOf.get(t.id)!.failure;
      return !f.component || !f.mode || !f.cause || !f.action;
    })
    .map((t) => t.id);
  const live = new Set(tickets.map((t) => t.id));
  const pauses = input.events.filter((e) => e.type === 'pause' && live.has(e.ticketId));
  const noReason = pauses.filter((e) => !e.reason || !e.reason.trim()).map((e) => e.ticketId);
  const plansWithReadings = new Map(
    input.pmPlans.filter((p) => p.readings.length > 0 && p.machineId).map((p) => [p.machineId!, p]),
  );
  const pmJobs = input.tickets.filter((t) => {
    if (t.raisedChannel !== 'pm' || t.status !== 'closed' || !t.machineId) return false;
    const day = closedDay(t, input.timeZone);
    return day !== null && inWindow(day, from, input.asOf) && plansWithReadings.has(t.machineId);
  });
  const noReadings = pmJobs
    .filter((t) => {
      const readings = reportOf.get(t.id)?.readings ?? null;
      return readings === null || Object.keys(readings).length === 0;
    })
    .map((t) => t.id);
  return {
    basis: basis(tickets.length, NEEDED, from, input.asOf),
    gaps: [
      gapOf('report', 'Closed breakdowns with no breakdown report', tickets.length, noReport),
      gapOf(
        'failure-codes',
        'Breakdown reports missing any of the four failure codes',
        reported.length,
        noCodes,
      ),
      gapOf('wait-reason', 'Pauses with no wait reason', pauses.length, noReason),
      gapOf(
        'pm-readings',
        'PM jobs with no readings where the plan asks for them',
        pmJobs.length,
        noReadings,
      ),
    ],
  };
}
