import { basis, byId, round1, analysisFrom } from './common.js';
import type { Basis, InsightInput } from './types.js';

/**
 * Insight 9, PM reading drift: the numbers a technician records on a PM job (wear measurements in mm on Cosmos's
 * plans), charted per machine and checklist item. Two flags, the simplest that mean something:
 *
 * - `trend`: the last four readings moved the same way three times in a row.
 * - `outside`: with at least eight earlier readings, the latest is more than three standard deviations from their
 *   mean (the machine's own normal band; no fixed limit is recorded on the plan today).
 *
 * A reading needs the plan to ask for it; readings on a job whose plan has since dropped the item still chart.
 */
export interface ReadingPoint {
  date: string;
  value: number;
  reportId: string;
  ticketId: string | null;
}

export interface ReadingSeries {
  machineId: string;
  machineCode: string;
  itemId: string;
  label: string;
  unit: string;
  /** Every reading in the window; `points` keeps only the latest for the chart. */
  readings: number;
  points: ReadingPoint[];
  band: { mean: number; low: number; high: number } | null;
  flag: 'trend' | 'outside' | null;
  direction: 'up' | 'down' | null;
}

export interface PmDrift {
  basis: Basis;
  series: ReadingSeries[];
  flagged: ReadingSeries[];
}

const BAND_MIN = 8;
const SIGMA = 3;
const TREND_STEPS = 3;
const NEEDED = 4;
const KEEP = 24;
const METER = 'meter';

function bandOf(values: readonly number[]): ReadingSeries['band'] {
  if (values.length < BAND_MIN) return null;
  const mean = values.reduce((s, v) => s + v, 0) / values.length;
  const sd = Math.sqrt(values.reduce((s, v) => s + (v - mean) ** 2, 0) / (values.length - 1));
  return {
    mean: round1(mean * 100) / 100,
    low: round1((mean - SIGMA * sd) * 100) / 100,
    high: round1((mean + SIGMA * sd) * 100) / 100,
  };
}

/** The direction of the last `TREND_STEPS` steps when all of them agree; null otherwise. */
export function trendOf(values: readonly number[]): 'up' | 'down' | null {
  if (values.length < TREND_STEPS + 1) return null;
  const tail = values.slice(-(TREND_STEPS + 1));
  const steps = tail.slice(1).map((v, i) => Math.sign(v - tail[i]!));
  if (steps.every((s) => s > 0)) return 'up';
  return steps.every((s) => s < 0) ? 'down' : null;
}

function seriesOf(
  key: string,
  raw: ReadingPoint[],
  code: string | undefined,
  item: { label: string; unit: string } | undefined,
): ReadingSeries {
  const [machineId, itemId] = key.split('|') as [string, string];
  const points = raw.sort(
    (a, b) => a.date.localeCompare(b.date) || a.reportId.localeCompare(b.reportId),
  );
  const values = points.map((p) => p.value);
  const band = bandOf(values.slice(0, -1));
  const latest = values[values.length - 1]!;
  const outside = band !== null && (latest < band.low || latest > band.high);
  const direction = trendOf(values);
  const flag = outside ? 'outside' : direction ? 'trend' : null;
  return {
    machineId,
    machineCode: code ?? machineId,
    itemId,
    label: item?.label ?? itemId,
    unit: item?.unit ?? '',
    readings: points.length,
    points: points.slice(-KEEP),
    band,
    flag,
    direction: outside ? (latest > band.mean ? 'up' : 'down') : direction,
  };
}

export function pmDrift(input: InsightInput): PmDrift {
  const from = analysisFrom(input);
  const machines = byId(input.machines);
  const labels = new Map<string, { label: string; unit: string }>();
  for (const plan of input.pmPlans)
    for (const item of plan.readings) labels.set(`${plan.machineId}|${item.id}`, item);
  const grouped = new Map<string, ReadingPoint[]>();
  for (const report of input.reports) {
    if (report.readings === null || report.date < from || report.date > input.asOf) continue;
    for (const [itemId, value] of Object.entries(report.readings)) {
      if (itemId === METER || !Number.isFinite(value)) continue;
      const key = `${report.machineId}|${itemId}`;
      const point = { date: report.date, value, reportId: report.id, ticketId: report.ticketId };
      grouped.set(key, [...(grouped.get(key) ?? []), point]);
    }
  }
  const series = [...grouped].map(([key, raw]) =>
    seriesOf(key, raw, machines.get(key.split('|')[0]!)?.code, labels.get(key)),
  );
  series.sort(
    (a, b) => a.machineCode.localeCompare(b.machineCode) || a.label.localeCompare(b.label),
  );
  const longest = series.reduce((max, s) => Math.max(max, s.readings), 0);
  return {
    basis: basis(longest, NEEDED, from, input.asOf),
    series,
    flagged: series.filter((s) => s.flag !== null),
  };
}
