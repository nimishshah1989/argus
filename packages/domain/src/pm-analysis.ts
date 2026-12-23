import type { PmAnalysisGroup, PmAnalysisReply, PmAnalysisRow } from '@uptimo/shared/pm-analysis';
import { pctOf } from './analytics/pm-compliance.js';

/**
 * PM analytics (ADR 0315, Bhaven's review row PM20): the points ticked on each PM, the average time a PM takes, and
 * that average by machine category. Pure: the rows come from the server, nothing here reads a clock or a database.
 *
 * - A PM's time is the machine time its report records. A PM with no time recorded (null) is left out of the average
 *   rather than read as zero, so `timed` says how many PMs the average stands on.
 * - The ticked share is points ticked over points asked, summed over the PMs filed against a checklist; a PM with no
 *   checklist is left out of it the same way (`withPoints`).
 */

/** The averages of one group of PMs. */
export function pmGroup(rows: readonly PmAnalysisRow[]): PmAnalysisGroup {
  const timed = rows.filter((row) => row.minutes !== null);
  const withPoints = rows.filter((row) => row.points !== null && row.points.total > 0);
  const asked = withPoints.reduce((sum, row) => sum + row.points!.total, 0);
  const ticked = withPoints.reduce(
    (sum, row) => sum + Math.min(row.points!.ticked, row.points!.total),
    0,
  );
  const total = timed.reduce((sum, row) => sum + row.minutes!, 0);
  return {
    pms: rows.length,
    timed: timed.length,
    avgMinutes: timed.length === 0 ? null : Math.round(total / timed.length),
    withPoints: withPoints.length,
    tickedPct: pctOf(ticked, asked),
  };
}

const newestFirst = (a: PmAnalysisRow, b: PmAnalysisRow): number =>
  b.date.localeCompare(a.date) ||
  a.machineCode.localeCompare(b.machineCode, undefined, { numeric: true });

/** The whole reply from the period's PMs. */
export function pmAnalysis(
  period: { from: string; to: string },
  rows: readonly PmAnalysisRow[],
): PmAnalysisReply {
  const pointed = rows.filter((row) => row.points !== null && row.points.total > 0);
  const pointsTotal = pointed.reduce((sum, row) => sum + row.points!.total, 0);
  const pointsTicked = pointed.reduce(
    (sum, row) => sum + Math.min(row.points!.ticked, row.points!.total),
    0,
  );
  const allTicked = pointed.filter((row) => row.points!.ticked >= row.points!.total).length;

  const groups = new Map<string | null, PmAnalysisRow[]>();
  for (const row of rows) {
    const key = row.category?.trim() || null;
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  const byCategory = [...groups.entries()]
    .map(([category, members]) => ({ category, ...pmGroup(members) }))
    .sort(
      (a, b) =>
        Number(a.category === null) - Number(b.category === null) ||
        (b.avgMinutes ?? -1) - (a.avgMinutes ?? -1) ||
        (a.category ?? '').localeCompare(b.category ?? ''),
    );

  return {
    from: period.from,
    to: period.to,
    all: {
      ...pmGroup(rows),
      allTicked,
      someUnticked: pointed.length - allTicked,
      pointsTotal,
      pointsTicked,
    },
    byCategory,
    rows: [...rows].sort(newestFirst),
  };
}
