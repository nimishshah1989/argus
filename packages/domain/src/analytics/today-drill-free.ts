import { breakdownFree } from './dashboard-flags.js';
import { machineDayNumber } from './machine-facts.js';
import { dayNumber } from './plant-date.js';
import { countedIds, isPm, sourcedReports } from './rows.js';
import type { Computer, EngineData, FigureValue } from './types.js';

/** A machine is running clean when its last breakdown is this many days back or more (the tile's own gap). */
const CLEAN_GAP = 30;

/** Each machine's last breakdown day and how many it had, from the rows the tile reads (logged, PM out). */
function lastBreakdowns(data: EngineData, asOfDay: number) {
  const logged = countedIds(data);
  const seen = new Map<string, { last: number; count: number }>();
  for (const row of sourcedReports(data)) {
    if (!logged.has(row.report.id) || isPm(row)) continue;
    const day = dayNumber(row.report.date);
    if (day === null || day > asOfDay) continue;
    const own = seen.get(row.report.machineId) ?? { last: day, count: 0 };
    seen.set(row.report.machineId, { last: Math.max(own.last, day), count: own.count + 1 });
  }
  return seen;
}

const isoOf = (day: number): string => new Date(day * 86_400_000).toISOString().slice(0, 10);

/**
 * Breakdown-free machines' drill-down (Bhaven's review row 18, the old tool's `drillBdFree`): the tile's own count and
 * record, and every CNC production machine in service on the run date with its last breakdown, the days since and its
 * breakdowns on record, longest clean first. Reads the run date, as the tile does.
 */
export const todayDrillFreeFigure: Computer = (input) => {
  const { data, asOf } = input;
  const asOfDay = dayNumber(asOf);
  if (asOfDay === null) return { value: null, drillIds: [] };
  const tile = breakdownFree(input).value as unknown as Record<string, unknown>;
  const excluded = new Set(data.settings?.excludedMachineIds ?? []);
  const seen = lastBreakdowns(data, asOfDay);
  const rows = data.machines
    .filter((m) => m.segment === 'CNC' && !excluded.has(m.id))
    .filter((m) => (machineDayNumber(m) ?? -Infinity) <= asOfDay)
    .map((machine) => {
      const own = seen.get(machine.id);
      const since = own === undefined ? null : asOfDay - own.last;
      return {
        machine: machine.code,
        category: machine.category?.trim() ?? '',
        cell: machine.cell?.trim() ?? '',
        last: own === undefined ? null : isoOf(own.last),
        since,
        breakdowns: own?.count ?? 0,
        clean: since === null || since >= CLEAN_GAP,
      };
    })
    .sort(
      (left, right) =>
        (right.since ?? Infinity) - (left.since ?? Infinity) ||
        left.machine.localeCompare(right.machine),
    );
  const value = {
    screen: 'dashboard',
    asOf,
    gap: CLEAN_GAP,
    runningClean: tile.runningClean,
    inService: tile.inService,
    record: tile.record,
    recordDay: tile.recordDay,
    rows,
  };
  return { value: value as unknown as FigureValue, drillIds: [] };
};
