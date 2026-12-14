import type { MachineSeed } from './cosmos-data.js';
import type { LogRow } from './cutover-sheets.js';
import { CREW, SEED, dayPlus, demoMachines, dice, pad, type Dice } from './demo-data.js';

/** The demo company's twelve months of breakdowns: log rows in the shape of the cutover workbook's phone rows. */

interface Fault {
  code: string;
  kind: 'E' | 'M';
  problem: string;
  action: string;
  spare: string;
  /** Typical minutes the machine stands. */
  down: number;
}

const FAULTS: readonly Fault[] = [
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

/** Machines that break down more than the rest, so the worst-machine views have a story. */
function weightedCodes(machines: readonly MachineSeed[]): string[] {
  return machines.flatMap((machine, i) => {
    const weight = i % 9 === 2 ? 7 : i % 5 === 0 ? 3 : 1;
    return Array.from<string>({ length: weight }).fill(machine.code);
  });
}

function breakdownRow(roll: Dice, codes: readonly string[], n: number, isoDay: string): LogRow {
  const fault = roll.pick(FAULTS);
  const shift = roll.next() < 0.62 ? '1' : '2';
  const crew = CREW.filter((_, i) => (shift === '1' ? i < 4 : i >= 4));
  const doneBy = roll.pick(crew);
  const helper = roll.next() < 0.3 ? roll.pick(crew.filter((name) => name !== doneBy)) : '';
  const downMin = Math.max(10, Math.round(fault.down * (0.5 + roll.next() * 1.4)));
  const responseMin = Math.min(downMin - 5, roll.whole(3, 35));
  const [year, month, day] = isoDay.split('-');
  return {
    recordId: `demo_bd_${pad(n, 4)}`,
    srNo: n,
    machineId: roll.pick(codes),
    date: `${day}-${month}-${year}`,
    shift,
    problem: fault.problem,
    observedBy: roll.pick(['Operator', 'Operator', 'Setter', 'Supervisor']),
    correctiveAction: fault.action,
    doneBy,
    supportedBy: helper,
    downMin,
    maintCode: fault.code,
    electMech: fault.kind,
    spares: fault.spare ? [fault.spare] : [],
    source: 'Demo',
    ticketNo: `BD-${pad(n, 4)}`,
    ticketId: `demo_${pad(n, 4)}`,
    responseMin,
    repairMin: downMin - responseMin,
    followMin: null,
  };
}

/**
 * Twelve months of breakdowns ending the day before `asOf`. Fewer on Sundays, and fewer in the later months than the
 * early ones, the way a plant that started doing its PMs would look.
 */
export function demoBreakdowns(asOf: string): LogRow[] {
  const roll = dice(SEED + 2);
  const codes = weightedCodes(demoMachines());
  const rows: LogRow[] = [];
  for (let back = 365; back >= 1; back -= 1) {
    const isoDay = dayPlus(asOf, -back);
    const sunday = new Date(`${isoDay}T00:00:00Z`).getUTCDay() === 0;
    const perDay = (sunday ? 0.5 : 2.2) * (0.75 + back / 730);
    const count = Math.floor(perDay) + (roll.next() < perDay % 1 ? 1 : 0);
    for (let i = 0; i < count; i += 1)
      rows.push(breakdownRow(roll, codes, rows.length + 1, isoDay));
  }
  return rows;
}
