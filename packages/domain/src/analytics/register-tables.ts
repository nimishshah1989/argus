import { metadataNumber, normalizeLabel } from './format.js';
import { machineAge } from './machine-facts.js';
import type { MachineRow } from './types.js';

/** The register machine lists (ticket 39): one table per register, printed as the platform prints it. */
export interface RegisterTable {
  title: string;
  header: string[];
  rows: string[][];
}

/** A value as the machine list prints it: a dash when the workbook holds nothing. */
const printed = (value: unknown): string =>
  value === null || value === undefined || String(value).trim() === '' ? '—' : String(value);

/** The ID cell the lists print; an excluded machine carries the platform's own badge text. */
const printedId = (machine: MachineRow): string =>
  machine.excludedFromProduction ? `${machine.code} NOT IN PRODUCTION DATA` : machine.code;

/** The machine's age as the list prints it, from the same completed-years rule as the age analysis. */
const printedAge = (machine: MachineRow, asOf: string): string => {
  const age = machineAge(machine, asOf);
  return age === null ? '—' : `${age}y`;
};

/** The L × W cell in millimetres, or a dash when either side is missing. */
function printedDims(machine: MachineRow): string {
  const length = metadataNumber(machine, 'length');
  const width = metadataNumber(machine, 'width');
  return length === null || width === null ? '—' : `${length} × ${width}`;
}

/** The CNC (and robot) machine list: segment, identity, age column, and its Edit/Move/Del row actions. */
export function cncTable(list: readonly MachineRow[], asOf: string): RegisterTable {
  return {
    title: '',
    header: [
      '#',
      'Machine ID',
      'Segment',
      'Category',
      'Make',
      'Model',
      'Serial',
      'Year',
      'Age',
      'Location',
      'Cell',
      'Power',
      '',
      '',
      '',
    ],
    rows: list.map((machine, index) => [
      String(index + 1),
      printedId(machine),
      printed(machine.segment),
      printed(machine.category === null ? null : normalizeLabel(machine.category)),
      printed(machine.make),
      printed(machine.model),
      printed(machine.serial),
      printed(machine.year),
      printedAge(machine, asOf),
      printed(machine.location),
      printed(machine.cell),
      printed(machine.powerKw),
      'Edit',
      'Move',
      'Del',
    ]),
  };
}

/** A conventional, process or utility machine list: its dimensions and its Edit/Del row actions. */
export function utilityTable(list: readonly MachineRow[], asOf: string): RegisterTable {
  return {
    title: '',
    header: [
      '#',
      'Machine ID',
      'Category',
      'Make',
      'Model',
      'Serial',
      'Year',
      'Age',
      'Location',
      'Cell',
      'Power (KVA)',
      'L × W (mm)',
      '',
      '',
    ],
    rows: list.map((machine, index) => [
      String(index + 1),
      printedId(machine),
      printed(machine.category === null ? null : normalizeLabel(machine.category)),
      printed(machine.make),
      printed(machine.model),
      printed(machine.serial),
      printed(machine.year),
      printedAge(machine, asOf),
      printed(machine.location),
      printed(machine.cell),
      printed(machine.powerKw),
      printedDims(machine),
      'Edit',
      'Del',
    ]),
  };
}
/** The DG list: capacity in place of load, dimensions, and Edit/Del. */
export function dgTable(list: readonly MachineRow[], asOf: string): RegisterTable {
  return {
    title: '',
    header: [
      '#',
      'DG ID',
      'Make',
      'Model',
      'Serial',
      'Year',
      'Age',
      'Location',
      'Cell',
      'Capacity (KVA)',
      'L × W (mm)',
      '',
      '',
    ],
    rows: list.map((machine, index) => [
      String(index + 1),
      printedId(machine),
      printed(machine.make),
      printed(machine.model),
      printed(machine.serial),
      printed(machine.year),
      printedAge(machine, asOf),
      printed(machine.location),
      printed(machine.cell),
      printed(machine.capacityKva),
      printedDims(machine),
      'Edit',
      'Del',
    ]),
  };
}
