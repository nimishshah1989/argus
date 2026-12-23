import type { MachineSeed } from './cosmos-data.js';
import type { LogRow } from './cutover-sheets.js';
import shape from './demo-shape.json' with { type: 'json' };
import { SEED, crewOn, dayPlus, demoMachines, dice, pad, type Dice } from './demo-data.js';

/** The demo company's twelve months of breakdowns: log rows in the shape of the cutover workbook's phone rows. */

export interface Fault {
  code: string;
  kind: 'E' | 'M';
  problem: string;
  action: string;
  spare: string;
  /** Typical minutes the machine stands. */
  down: number;
}

export const FAULTS: readonly Fault[] = [
  {
    code: 'E',
    kind: 'E',
    problem: 'Machine not starting, control power trips',
    action: 'Replaced control fuse and tightened terminals',
    spare: 'Control fuse 6A',
    down: 45,
  },
  {
    code: 'E',
    kind: 'E',
    problem: 'Proximity sensor not sensing',
    action: 'Replaced proximity sensor and set the gap',
    spare: 'Proximity sensor M12',
    down: 35,
  },
  {
    code: 'AX',
    kind: 'E',
    problem: 'X axis servo alarm',
    action: 'Cleaned encoder connector, reset drive',
    spare: '',
    down: 90,
  },
  {
    code: 'AX',
    kind: 'M',
    problem: 'Z axis backlash, size variation',
    action: 'Adjusted ball screw nut and backlash value',
    spare: '',
    down: 150,
  },
  {
    code: 'SP',
    kind: 'M',
    problem: 'Spindle noise at high speed',
    action: 'Replaced spindle bearing set',
    spare: 'Spindle bearing set',
    down: 420,
  },
  {
    code: 'SP',
    kind: 'E',
    problem: 'Spindle drive overload alarm',
    action: 'Checked load, reset drive, cleaned cooling fan',
    spare: '',
    down: 70,
  },
  {
    code: 'ATC',
    kind: 'M',
    problem: 'Tool changer stuck between pockets',
    action: 'Freed the arm, aligned the pocket, replaced spring',
    spare: 'ATC arm spring',
    down: 110,
  },
  {
    code: 'LB',
    kind: 'M',
    problem: 'Lubrication low pressure alarm',
    action: 'Cleaned lubrication filter and topped up oil',
    spare: 'Lubrication filter',
    down: 40,
  },
  {
    code: 'CON',
    kind: 'M',
    problem: 'Chip conveyor jammed',
    action: 'Cleared chips and replaced the shear pin',
    spare: 'Shear pin',
    down: 30,
  },
  {
    code: 'HY',
    kind: 'M',
    problem: 'Hydraulic oil leak at chuck cylinder',
    action: 'Replaced cylinder seal kit',
    spare: 'Seal kit',
    down: 180,
  },
  {
    code: 'HY',
    kind: 'M',
    problem: 'Chuck pressure dropping',
    action: 'Replaced pressure relief valve',
    spare: 'Relief valve',
    down: 95,
  },
  {
    code: 'PNU',
    kind: 'M',
    problem: 'Air pressure low at machine',
    action: 'Replaced leaking air pipe and connector',
    spare: 'PU pipe 8 mm',
    down: 25,
  },
  {
    code: 'M',
    kind: 'M',
    problem: 'Coolant pump not delivering',
    action: 'Cleaned coolant tank and replaced the pump',
    spare: 'Coolant pump',
    down: 60,
  },
  {
    code: 'M',
    kind: 'M',
    problem: 'Door interlock damaged',
    action: 'Replaced door interlock switch',
    spare: 'Door interlock switch',
    down: 50,
  },
  {
    code: 'MIS',
    kind: 'M',
    problem: 'Work lamp and telescopic cover damaged',
    action: 'Repaired the cover and replaced the lamp',
    spare: 'LED work lamp',
    down: 30,
  },
];

/**
 * The statistical shape comes from a real plant's history (demo-shape.json: shares and quantiles only, see
 * tools/demo-shape-extract.mjs); every name, machine code and text below is invented, and the numbers are derived from those aggregates.
 */

/** A value at probability `u` (0..1) of an empirical distribution given as 21 evenly spaced quantiles. */
function fromQuantiles(quantiles: readonly number[], u: number): number {
  const at = u * (quantiles.length - 1);
  const low = Math.floor(at);
  const a = quantiles[low] as number;
  const b = (quantiles[Math.min(low + 1, quantiles.length - 1)] as number) ?? a;
  return a + (b - a) * (at - low);
}
/** The one stray 10-day stop in the source history would make every demo chart's top bar absurd: cut at the 95th. */
const DOWN = shape.downMinQuantiles.slice(0, 20);
const RESPONSE = shape.responseMinQuantiles.slice(0, 20);
const MEDIAN_DOWN = fromQuantiles(DOWN, 0.5);

/** How likely each fault is: its code's share of real breakdowns, split among the demo faults with that code. */
const FAULT_WEIGHT = FAULTS.map((fault) => {
  const share = (shape.codeShare as Record<string, number>)[fault.code] ?? 0.005;
  return share / FAULTS.filter((other) => other.code === fault.code).length;
});

/**
 * About one breakdown in 33 runs past a day's shift, 12 to 48 hours, as the real plant's do (it has about 3% over
 * 12 hours a year). Without them the Why-Why page, which lists breakdowns past its 12-hour limit, has nothing to show.
 * The same draw `u` decides it, so the demo's other numbers and its ticket count stay as they were.
 */
const LONG_FROM = 0.97;
const LONG_MIN = { from: 12 * 60 + 15, to: 48 * 60 };

function downMinutes(u: number, fault: Fault): number {
  if (u > LONG_FROM) {
    const share = (u - LONG_FROM) / (1 - LONG_FROM);
    return Math.round(LONG_MIN.from + share * (LONG_MIN.to - LONG_MIN.from));
  }
  const typical = fromQuantiles(DOWN, u) * (fault.down / MEDIAN_DOWN) ** 0.5;
  return Math.max(10, Math.round(typical));
}

function pickFault(roll: Dice): Fault {
  let at = roll.next() * FAULT_WEIGHT.reduce((a, b) => a + b, 0);
  for (const [i, weight] of FAULT_WEIGHT.entries()) {
    at -= weight;
    if (at <= 0) return FAULTS[i] as Fault;
  }
  return FAULTS[0] as Fault;
}

/**
 * Machines that break down more than the rest, with the real plant's concentration (about 28% of breakdowns on the
 * worst tenth of the machines, 47% on the worst fifth): weight falls with a machine's place in a fixed shuffled order.
 */
function machineWeights(machines: readonly MachineSeed[]): {
  codes: string[];
  cumulative: number[];
} {
  const roll = dice(SEED + 3);
  const order = machines.map((m) => m.code).sort(() => roll.next() - 0.5);
  const weights = order.map((_, rank) => (rank + 1) ** -0.62);
  let sum = 0;
  return { codes: order, cumulative: weights.map((w) => (sum += w)) };
}

function pickMachine(roll: Dice, table: ReturnType<typeof machineWeights>): string {
  const at = roll.next() * (table.cumulative.at(-1) as number);
  return table.codes[table.cumulative.findIndex((c) => c >= at)] as string;
}

function breakdownRow(
  roll: Dice,
  table: ReturnType<typeof machineWeights>,
  n: number,
  isoDay: string,
): LogRow {
  const fault = pickFault(roll);
  const shift = roll.next() < shape.shiftOneShare ? '1' : '2';
  const crew = crewOn(shift);
  const doneBy = roll.pick(crew);
  const helper = roll.next() < 0.3 ? roll.pick(crew.filter((name) => name !== doneBy)) : '';
  // Real durations (long right tail), leaning towards what this kind of fault takes.
  const downMin = downMinutes(roll.next(), fault);
  const responseMin = Math.max(
    1,
    Math.min(downMin - 5, Math.round(fromQuantiles(RESPONSE, roll.next()))),
  );
  const [year, month, day] = isoDay.split('-');
  return {
    recordId: `demo_bd_${pad(n, 4)}`,
    srNo: n,
    machineId: pickMachine(roll, table),
    date: `${day}-${month}-${year}`,
    shift,
    problem: fault.problem,
    observedBy: roll.pick(['Operator', 'Operator', 'Operator', 'Setter', 'Supervisor']),
    correctiveAction: fault.action,
    doneBy,
    supportedBy: helper,
    downMin,
    maintCode: fault.code,
    electMech: fault.kind,
    spares: fault.spare && roll.next() < 0.7 ? [fault.spare] : [],
    source: 'Demo',
    ticketNo: `BD-${pad(n, 4)}`,
    ticketId: `demo_${pad(n, 4)}`,
    responseMin,
    repairMin: downMin - responseMin,
    followMin: null,
  };
}

/** About 1.3 breakdowns per machine each month: the real plant's rate for its CNC machines, rounded up for a livelier demo. */
const PER_MACHINE_PER_DAY = 0.043;

/** The plant's size and how far back its history goes; the demo is `{ times: 1, days: 365 }`. */
export interface HistorySize {
  /** Fleet factor, as `demoMachines(times)`. */
  times: number;
  /** Days of history before `asOf`. */
  days: number;
}

/**
 * Twelve months of breakdowns ending the day before `asOf` (or `size.days` of them): a weekday rhythm and a
 * rainy-season rise taken from the real plant, and a plant that starts doing its PMs, so the later months are a
 * little calmer. Years before the last one stay at that first year's rate.
 */
export function demoBreakdowns(
  asOf: string,
  size: HistorySize = { times: 1, days: 365 },
): LogRow[] {
  const roll = dice(SEED + 2);
  const machines = demoMachines(size.times);
  const table = machineWeights(machines);
  const weekday = shape.weekdayWeight as Record<string, number>;
  const rows: LogRow[] = [];
  for (let back = size.days; back >= 1; back -= 1) {
    const isoDay = dayPlus(asOf, -back);
    const date = new Date(`${isoDay}T00:00:00Z`);
    // Months the source history never saw (or half-saw) stay at an average month: no gaps in a demo.
    const season = Math.min(
      1.5,
      Math.max(0.8, (shape.monthWeight as Record<string, number>)[date.getUTCMonth()] ?? 1),
    );
    const perDay =
      PER_MACHINE_PER_DAY *
      machines.length *
      (weekday[date.getUTCDay()] ?? 1) *
      season *
      (0.8 + Math.min(back, 365) / 1500);
    // The last days always have one, so "yesterday" is never an empty page on demo day.
    const count = Math.max(
      back <= 3 ? 1 : 0,
      Math.floor(perDay) + (roll.next() < perDay % 1 ? 1 : 0),
    );
    for (let i = 0; i < count; i += 1)
      rows.push(breakdownRow(roll, table, rows.length + 1, isoDay));
  }
  return rows;
}
