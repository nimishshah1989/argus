import { calendarMonths, hoursIn, spanOf, yearToDate, type Period } from './availability.js';
import { plantEventMinutes } from './plant-events.js';
import { a1Context } from './a1-bd-pm.js';
import { safeFraction } from './a1-months.js';
import { availableHoursFor, cellAt, periodMonthWindow, type HoursWindow } from './hours.js';
import { isProduction, machineAge } from './machine-facts.js';
import { dayNumber } from './plant-date.js';
import { breakdownLog, countedIds, isNoDowntime, isPm, type SourcedReport } from './rows.js';
import type { Computer, EngineData, FigureValue, MachineRow } from './types.js';

/**
 * Today's drill-downs (Bhaven's review row 18): what each tile of the old tool's Dashboard opened, ported from its
 * `drillEntries`, `drillAvail`, `drillBdPct`, `drillDaily` and `drillPerMachine`. The engine picks the rows and the
 * hours exactly as the tile it opens from does (computers.ts), and sends them as plain values; the face groups,
 * filters and prints them. Breakdown-free machines read the run date, so they are their own key (`today-drill-free.ts`).
 */

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAY_MS = 86_400_000;
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** One non-PM log row, with what each tile asks of it. */
export interface DrillEntry {
  date: string;
  machine: string;
  cell: string;
  shift: string;
  problem: string;
  code: string;
  doneBy: string[];
  /** The row's stored minutes: downtime for a breakdown, the recorded time for a NO DT entry. */
  minutes: number;
  noDowntime: boolean;
  /** In the counted log (ADR 0068): Total breakdowns and NO DT read only these. */
  counted: boolean;
  /** Its machine is production data: Total breakdowns and the daily averages read only these. */
  production: boolean;
}

/** The flags of a row, packed as the face reads them: 1 NO DT, 2 counted, 4 production. */
export const FLAG = { noDowntime: 1, counted: 2, production: 4 } as const;

/**
 * The rows as columns, so a plant's whole log costs one name per column, not per row (the figures reply carries
 * every figure): row i is `date[i]`, `machine[i]` and so on. A machine's model and category are sent once, by code.
 */
export interface DrillColumns {
  date: string[];
  machine: string[];
  cell: string[];
  shift: string[];
  problem: string[];
  code: string[];
  doneBy: string[][];
  minutes: number[];
  flags: number[];
  machines: Record<string, { model: string; category: string }>;
}

const text = (value: string | null | undefined): string => value?.trim() ?? '';

function entryOf(
  row: SourcedReport,
  machines: ReadonlyMap<string, MachineRow>,
  data: EngineData,
  counted: ReadonlySet<string>,
): DrillEntry {
  const machine = machines.get(row.report.machineId);
  return {
    date: row.report.date,
    machine: machine?.code ?? '',
    cell: machine ? cellAt(machine, data.moves, row.report.date) : '',
    shift: text(row.report.shift),
    problem: text(row.report.problem),
    code: text(row.report.maintCode),
    doneBy: row.report.doneBy.map((name) => name.trim()).filter((name) => name !== ''),
    minutes: row.report.downtimeMin,
    noDowntime: isNoDowntime(row),
    counted: counted.has(row.report.id),
    production: machine ? !machine.excludedFromProduction : true,
  };
}

/** Every non-PM row of both logs in the span, newest first. */
function drillRows(data: EngineData): SourcedReport[] {
  return breakdownLog(data)
    .filter((row) => !isPm(row))
    .sort((left, right) => right.report.date.localeCompare(left.report.date));
}

/** The rows as the three entry drills and the daily pattern read them. */
export function drillEntries(data: EngineData): DrillEntry[] {
  const machines = new Map(data.machines.map((machine) => [machine.id, machine]));
  const counted = countedIds(data);
  return drillRows(data).map((row) => entryOf(row, machines, data, counted));
}

const flagsOf = (e: DrillEntry): number =>
  (e.noDowntime ? FLAG.noDowntime : 0) |
  (e.counted ? FLAG.counted : 0) |
  (e.production ? FLAG.production : 0);

/** The entries as columns, with each machine's model and category once. */
export function drillColumns(entries: readonly DrillEntry[], data: EngineData): DrillColumns {
  const machines: DrillColumns['machines'] = {};
  for (const machine of data.machines)
    machines[machine.code] = { model: text(machine.model), category: text(machine.category) };
  return {
    date: entries.map((e) => e.date),
    machine: entries.map((e) => e.machine),
    cell: entries.map((e) => e.cell),
    shift: entries.map((e) => e.shift),
    problem: entries.map((e) => e.problem),
    code: entries.map((e) => e.code),
    doneBy: entries.map((e) => e.doneBy),
    minutes: entries.map((e) => e.minutes),
    flags: entries.map(flagsOf),
    machines,
  };
}

/** A cell's or the plant's split of available hours, counted exactly as the Today tiles count them. */
interface Split {
  machines: number;
  available: number;
  bdHours: number;
  pmHours: number;
}

const hoursOf = (rows: readonly SourcedReport[]): number =>
  rows.reduce((sum, row) => sum + row.report.downtimeMin, 0) / 60;
const isDowntime = (row: SourcedReport): boolean => !isPm(row) && !isNoDowntime(row);

/**
 * Availability and BD % by cell, read the way the Fleet availability and Plant BD % tiles read them (computers.ts):
 * the production fleet's available hours over the span, downtime and PM hours of the production rows in the span,
 * each row in the cell its machine stood in that day. The plant line adds the plant events the availability tile
 * also takes off, so the page's plant availability is the tile's.
 */
function bySplit(data: EngineData, asOf: string, annual: number) {
  const period = spanOf(data, asOf);
  const production = data.machines.filter(isProduction);
  const excluded = new Set(data.machines.filter((m) => m.excludedFromProduction).map((m) => m.id));
  const byId = new Map(data.machines.map((m) => [m.id, m]));
  const rows = breakdownLog(data).filter(
    (row) =>
      !excluded.has(row.report.machineId) &&
      row.report.date >= period.from &&
      row.report.date <= period.to,
  );
  const cells = new Map<string, Split & { cell: string }>();
  const cellOf = (key: string) => {
    const own = cells.get(key) ?? { cell: key, machines: 0, available: 0, bdHours: 0, pmHours: 0 };
    cells.set(key, own);
    return own;
  };
  for (const machine of production) {
    const own = cellOf(cellAt(machine, data.moves, period.to));
    own.machines += 1;
    own.available += hoursIn(machine, annual, period);
  }
  for (const row of rows) {
    const machine = byId.get(row.report.machineId);
    const own = cellOf(machine ? cellAt(machine, data.moves, row.report.date) : '');
    if (isPm(row)) own.pmHours += row.report.downtimeMin / 60;
    else if (isDowntime(row)) own.bdHours += row.report.downtimeMin / 60;
  }
  const plant: Split & { eventHours: number } = {
    machines: production.length,
    available: production.reduce((sum, m) => sum + hoursIn(m, annual, period), 0),
    bdHours: hoursOf(rows.filter(isDowntime)),
    pmHours: hoursOf(rows.filter(isPm)),
    eventHours: plantEventMinutes(data, asOf, production) / 60,
  };
  return {
    plant,
    cells: [...cells.values()].filter((c) => c.available > 0 || c.bdHours + c.pmHours > 0),
    from: period.from,
    to: period.to,
  };
}

/** Each recorded month's BD % and PM % of that month's available hours; a month with none available is a gap. */
function monthlyShares(data: EngineData, asOf: string, annual: number) {
  const ctx = a1Context(data, asOf, annual);
  const window = (month: Parameters<typeof periodMonthWindow>[0]): HoursWindow => ({
    ...periodMonthWindow(month, ctx.period),
    annualHours: annual,
  });
  const years = new Map<number, { month: string; bd: number | null; pm: number | null }[]>();
  for (const month of calendarMonths(ctx.period)) {
    const available = ctx.machines.reduce((sum, m) => sum + availableHoursFor(m, window(month)), 0);
    const own = ctx.entries.filter((entry) => entry.month === month.key);
    const bd = own.filter((e) => !isPm(e.row)).reduce((sum, e) => sum + e.hours, 0);
    const pm = own.filter((e) => isPm(e.row)).reduce((sum, e) => sum + e.hours, 0);
    const row = years.get(month.year) ?? [];
    row.push({
      month: MONTHS[month.month - 1]!,
      bd: available > 0 && month.state === 'recorded' ? safeFraction(bd, available) : null,
      pm: available > 0 && month.state === 'recorded' ? safeFraction(pm, available) : null,
    });
    years.set(month.year, row);
  }
  return [...years.entries()].map(([year, months]) => ({ year, months }));
}

const isoOf = (day: number): string => new Date(day * DAY_MS).toISOString().slice(0, 10);

/**
 * The production log's counted breakdowns and downtime minutes per date, in one pass (a pass per day was days x rows:
 * a quarter of a second a run at five years).
 */
function perDate(entries: readonly DrillEntry[]) {
  const byDate = new Map<string, { breakdowns: number; minutes: number }>();
  for (const e of entries) {
    if (!e.production) continue;
    const own = byDate.get(e.date) ?? { breakdowns: 0, minutes: 0 };
    byDate.set(e.date, own);
    if (e.counted) own.breakdowns += 1;
    if (!e.noDowntime) own.minutes += e.minutes;
  }
  return byDate;
}

/**
 * Every day from the first to the last breakdown of the counted production log, a no-records month's days left
 * out (the tiles' own `recordDays`), each with its breakdowns and its downtime hours. A day with none counts as zero.
 */
function dailyPattern(entries: readonly DrillEntry[], period: Period) {
  const counted = entries.filter((e) => e.counted && e.production);
  const dates = counted.map((e) => e.date).sort();
  const first = dayNumber(dates[0] ?? '');
  const last = dayNumber(dates.at(-1) ?? '');
  if (first === null || last === null) return [];
  const skip = new Set(period.noRecords ?? []);
  const byDate = perDate(entries);
  const days = [];
  for (let day = first; day <= last; day += 1) {
    const date = isoOf(day);
    if (skip.has(date.slice(0, 7))) continue;
    const own = byDate.get(date);
    days.push({
      date,
      weekday: WEEKDAYS[new Date(day * DAY_MS).getUTCDay()]!,
      breakdowns: own?.breakdowns ?? 0,
      hours: (own?.minutes ?? 0) / 60,
    });
  }
  return days;
}

/** Every CNC machine with its breakdowns (PM out, NO DT in at zero hours) and downtime, worst first. */
function perMachine(data: EngineData, entries: readonly DrillEntry[], asOf: string) {
  const cnc = data.machines.filter((machine) => machine.segment === 'CNC');
  const byMachine = new Map<string, DrillEntry[]>();
  for (const e of entries) {
    const own = byMachine.get(e.machine) ?? [];
    byMachine.set(e.machine, own);
    own.push(e);
  }
  const rows = cnc.map((machine) => {
    const own = byMachine.get(machine.code) ?? [];
    const minutes = own.filter((e) => !e.noDowntime).reduce((sum, e) => sum + e.minutes, 0);
    return {
      machine: machine.code,
      model: text(machine.model),
      category: text(machine.category),
      cell: text(machine.cell),
      age: machineAge(machine, asOf),
      breakdowns: own.length,
      hours: minutes / 60,
    };
  });
  // The tile's own average: every downtime hour of the span over the CNC machines (computers.ts).
  const downtime = entries.filter((e) => !e.noDowntime).reduce((sum, e) => sum + e.minutes, 0);
  return {
    average: cnc.length > 0 ? downtime / 60 / cnc.length : 0,
    rows: rows.sort((left, right) => right.hours - left.hours),
  };
}

/** The drill-downs of every Today tile but Breakdown-free machines, for the span the run names. */
export const todayDrillsFigure: Computer = ({ data, asOf, profile }) => {
  const annual = profile.prodHrsPerDay * profile.workDaysPerYear;
  const entries = drillEntries(data);
  const production = data.machines.filter(isProduction);
  if (production.length === 0 || entries.length === 0) return { value: null, drillIds: [] };
  const value = {
    screen: 'dashboard',
    asOf,
    entries: drillColumns(entries, data),
    split: bySplit(data, asOf, annual),
    months: monthlyShares(data, asOf, annual),
    days: dailyPattern(entries, data.period ?? yearToDate(asOf)),
    perMachine: perMachine(data, entries, asOf),
  };
  return {
    value: value as unknown as FigureValue,
    drillIds: drillRows(data).map((row) => row.ticket.id),
  };
};
