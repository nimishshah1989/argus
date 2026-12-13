import { basis, byId, groupBy, inWindow, WINDOW_DAYS, windowStart } from './common.js';
import { isFix } from './first-fix.js';
import type { Basis, InsightInput, InsightPerson, InsightReport } from './types.js';

/**
 * Insight 6, who knows how to fix what: the machines and breakdown categories that only one person has fixed in the
 * last year, and the ones whose only fixer has left. It reads who did the work on each breakdown report (history
 * rows name them too). It is a coverage view, not a ranking: it never orders people by speed or count (the
 * per-person figures question in DATA-MAP section 8 is still open).
 */
export interface Fixer {
  personId: string;
  name: string;
  active: boolean;
  fixes: number;
}

export interface CoverageRow {
  key: string;
  label: string;
  fixes: number;
  fixers: Fixer[];
  /** One active person, or none. */
  risk: 'single' | 'none-active' | null;
}

export interface Coverage {
  basis: Basis;
  machines: CoverageRow[];
  categories: CoverageRow[];
}

const NEEDED = 30;
/** A machine or category needs this many fixes before one fixer is a pattern rather than chance. */
const LEAST_FIXES = 3;

function rowOf(
  key: string,
  label: string,
  reports: readonly InsightReport[],
  people: ReadonlyMap<string, InsightPerson>,
): CoverageRow {
  const counts = new Map<string, number>();
  for (const report of reports)
    for (const person of new Set(report.doneBy)) counts.set(person, (counts.get(person) ?? 0) + 1);
  const fixers = [...counts]
    .map(([personId, fixes]) => {
      const person = people.get(personId);
      return {
        personId,
        name: person?.displayName ?? 'Unknown',
        active: person?.active ?? false,
        fixes,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
  const active = fixers.filter((f) => f.active).length;
  const risk =
    reports.length < LEAST_FIXES || fixers.length === 0
      ? null
      : active === 0
        ? 'none-active'
        : active === 1
          ? 'single'
          : null;
  return { key, label, fixes: reports.length, fixers, risk };
}

const riskFirst = (a: CoverageRow, b: CoverageRow): number => {
  const rank = (row: CoverageRow) =>
    row.risk === 'none-active' ? 0 : row.risk === 'single' ? 1 : 2;
  return rank(a) - rank(b) || b.fixes - a.fixes || a.label.localeCompare(b.label);
};

export function coverage(input: InsightInput): Coverage {
  const from = windowStart(input.asOf, WINDOW_DAYS.history);
  const people = byId(input.people);
  const machines = byId(input.machines);
  const fixes = input.reports.filter(
    (r) => isFix(r) && r.doneBy.length > 0 && inWindow(r.date, from, input.asOf),
  );
  const machineRows = [...groupBy(fixes, (r) => r.machineId)].map(([id, rows]) =>
    rowOf(id, machines.get(id)?.code ?? id, rows, people),
  );
  const categoryRows = [...groupBy(fixes, (r) => r.category?.trim() || null)].map(([cat, rows]) =>
    rowOf(cat, cat, rows, people),
  );
  return {
    basis: basis(fixes.length, NEEDED, from, input.asOf),
    machines: machineRows.sort(riskFirst),
    categories: categoryRows.sort(riskFirst),
  };
}
