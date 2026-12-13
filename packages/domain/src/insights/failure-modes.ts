import {
  basis,
  byId,
  daysBetween,
  groupBy,
  hoursOf,
  inWindow,
  round1,
  sum,
  analysisFrom,
} from './common.js';
import { isFix } from './first-fix.js';
import type { Basis, InsightInput, InsightMachine, InsightReport } from './types.js';

/**
 * Insight 8, failure modes by component and machine model. It reads the four failure codes on breakdown reports
 * (live reports carry them; an old history row falls back to its maintenance code, `componentReader`). For each component: how often it failed, the downtime,
 * the commonest mode and cause, and how long it lasts between failures on the same machine (the median gap between
 * two failures of that component on one machine). The same cut by make and model shows a weakness of a machine
 * type rather than of one machine.
 */
export interface ComponentRow {
  component: string;
  failures: number;
  downtimeHours: number;
  machines: number;
  topMode: string | null;
  topCause: string | null;
  /** Median days between two failures of this component on one machine; null with no repeat. */
  medianLifeDays: number | null;
  reportIds: string[];
}

export interface ModelRow {
  model: string;
  component: string;
  failures: number;
  /** Machines of this model, and how many of them had this component fail. */
  fleet: number;
  affected: number;
  downtimeHours: number;
}

export interface FailureModes {
  basis: Basis;
  coded: number;
  components: ComponentRow[];
  models: ModelRow[];
}

const NEEDED = 15;
const TOP = 15;

const norm = (text: string | null): string | null => {
  const value = text?.trim();
  return value ? value : null;
};

function topOf(values: readonly (string | null)[]): string | null {
  const counts = new Map<string, number>();
  for (const value of values) if (value) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] ?? null;
}

function medianGap(reports: readonly InsightReport[]): number | null {
  const gaps: number[] = [];
  for (const own of groupBy(reports, (r) => r.machineId).values()) {
    const dates = own.map((r) => r.date).sort();
    for (let i = 1; i < dates.length; i += 1) {
      const gap = daysBetween(dates[i - 1]!, dates[i]!);
      if (gap !== null && gap > 0) gaps.push(gap);
    }
  }
  if (gaps.length === 0) return null;
  gaps.sort((a, b) => a - b);
  const mid = Math.floor(gaps.length / 2);
  return gaps.length % 2 ? gaps[mid]! : round1((gaps[mid - 1]! + gaps[mid]!) / 2);
}

const modelOf = (machine: InsightMachine | undefined): string | null => {
  if (!machine) return null;
  const name = [machine.make, machine.model].map(norm).filter(Boolean).join(' ');
  return name === '' ? null : name;
};

/**
 * What failed: the report's failure component, else, for an old history row only (it has no failure codes), its maintenance
 * code's label such as `ATC (Automatic Tool Changer)` or `E (Electrical)`. Bhavin's codes mix systems and trades, so
 * the history cut is coarser than the live one; it is what the old log can say.
 */
export function componentReader(input: InsightInput): (r: InsightReport) => string | null {
  const history = new Set(input.tickets.filter((t) => t.source === 'history').map((t) => t.id));
  return (r) =>
    norm(r.failure.component) ??
    (r.ticketId !== null && history.has(r.ticketId) ? norm(r.maintLabel) : null);
}

export function failureModes(input: InsightInput): FailureModes {
  const from = analysisFrom(input);
  const componentOf = componentReader(input);
  const machines = byId(input.machines);
  const coded = input.reports.filter(
    (r) => isFix(r) && componentOf(r) !== null && inWindow(r.date, from, input.asOf),
  );
  const component = (r: InsightReport) => componentOf(r)!.toLowerCase();
  const components = [...groupBy(coded, component)].map(([, rows]) => ({
    component: componentOf(rows[0]!)!,
    failures: rows.length,
    downtimeHours: hoursOf(sum(rows.map((r) => r.downtimeMin))),
    machines: new Set(rows.map((r) => r.machineId)).size,
    topMode: topOf(rows.map((r) => norm(r.failure.mode))),
    topCause: topOf(rows.map((r) => norm(r.failure.cause))),
    medianLifeDays: medianGap(rows),
    reportIds: rows.map((r) => r.id),
  }));
  const fleet = groupBy(
    input.machines.filter((m) => m.status !== 'scrapped'),
    modelOf,
  );
  const models = [
    ...groupBy(coded, (r) => {
      const model = modelOf(machines.get(r.machineId));
      return model === null ? null : `${model}|${component(r)}`;
    }),
  ].map(([key, rows]) => {
    const model = key.slice(0, key.indexOf('|'));
    return {
      model,
      component: componentOf(rows[0]!)!,
      failures: rows.length,
      fleet: fleet.get(model)?.length ?? 0,
      affected: new Set(rows.map((r) => r.machineId)).size,
      downtimeHours: hoursOf(sum(rows.map((r) => r.downtimeMin))),
    };
  });
  return {
    basis: basis(coded.length, NEEDED, from, input.asOf),
    coded: coded.length,
    components: components
      .sort(
        (a, b) =>
          b.downtimeHours - a.downtimeHours ||
          b.failures - a.failures ||
          a.component.localeCompare(b.component),
      )
      .slice(0, TOP),
    models: models
      .filter((m) => m.affected >= 2)
      .sort(
        (a, b) =>
          b.affected - a.affected || b.failures - a.failures || a.model.localeCompare(b.model),
      )
      .slice(0, TOP),
  };
}
