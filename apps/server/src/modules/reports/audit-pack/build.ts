import { PRODUCT_NAME } from '@uptimo/shared/product';
import { availableHours } from '@uptimo/domain/availability';
import { isProduction } from '@uptimo/domain/machine-facts';
import type { MachineRow } from '@uptimo/domain';
import { AUDIT_REGISTERS, type AuditRegisterId } from '@uptimo/shared';
import { DEFAULT_MACHINE_CRITICALITY } from '@uptimo/shared/plant-settings';
import {
  addMonths,
  begin,
  countText,
  inRange,
  monthsBetween,
  round,
  type AuditPack,
  type AuditRegister,
  type Cell,
  type PackInput,
} from './common.js';
import { pmRegister } from './pm-register.js';

export { addMonths };
export type { AuditPack, AuditRegister, Cell, ChangeEntry, PackInput } from './common.js';

function machineList(input: PackInput): AuditRegister {
  const reg = begin(input, 'machines');
  const machines = [...input.data.machines].sort((a, b) => a.code.localeCompare(b.code));
  reg.columns = [
    'Machine',
    'Segment',
    'Category',
    'Cell',
    'Make',
    'Model',
    'Serial no.',
    'Year',
    'Criticality',
    'Status',
  ];
  reg.rows = machines.map((m) => [
    m.code,
    m.segment,
    m.category,
    m.cell,
    m.make,
    m.model,
    m.serial ?? null,
    m.year,
    // A machine never given one is B by the plant's rule, as Settings > Machines shows it (29 Dec: the pack said
    // "34 have no criticality" while Settings said 0).
    m.criticality ?? DEFAULT_MACHINE_CRITICALITY,
    m.status,
  ]);
  reg.summary = [`${machines.length} machines and utilities, as listed on ${input.to}`];
  const missing = (label: string, test: (m: MachineRow) => boolean): void => {
    const n = machines.filter(test).length;
    if (n > 0) reg.gaps.push(`${countText(n, 'machine has', 'machines have')} no ${label}`);
  };
  missing('make', (m) => !m.make);
  missing('serial number', (m) => !m.serial);
  missing('year', (m) => m.year === null);
  return reg;
}

function breakdownRegister(input: PackInput): AuditRegister {
  const reg = begin(input, 'breakdowns');
  const { data, from, to } = input;
  const code = new Map(data.machines.map((m) => [m.id, m.code]));
  const people = new Map(data.people.map((p) => [p.id, p.displayName]));
  const rows = data.reports
    .filter((r) => inRange(r.date, from, to))
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  reg.columns = [
    'Date',
    'Machine',
    'Shift',
    'Problem',
    'Down (min)',
    'Root cause',
    'Corrective action',
    'Done by',
  ];
  reg.rows = rows.map((r) => [
    r.date,
    code.get(r.machineId) ?? '-',
    r.shift,
    r.problem,
    r.downtimeMin,
    r.rootCause,
    r.correctiveAction ?? null,
    r.doneBy.map((id) => people.get(id) ?? '-').join(', ') || null,
  ]);
  const total = rows.reduce((sum, r) => sum + r.downtimeMin, 0);
  reg.summary = [
    `${countText(rows.length, 'breakdown', 'breakdowns')}, ${round(total / 60, 1)} hours down in total`,
  ];
  const noCause = rows.filter((r) => !r.rootCause).length;
  const noAction = rows.filter((r) => !r.correctiveAction).length;
  if (noCause > 0)
    reg.gaps.push(
      `${countText(noCause, 'breakdown, on any machine, has', 'breakdowns, on any machine, have')} no root cause`,
    );
  if (noAction > 0)
    reg.gaps.push(
      `${countText(noAction, 'breakdown, on any machine, has', 'breakdowns, on any machine, have')} no corrective action`,
    );
  return reg;
}

function figures(count: number, hours: number, available: number): [Cell, Cell, Cell] {
  const mttr = count > 0 ? round(hours / count, 2) : null;
  const mtbf = count > 0 ? round((available - hours) / count, 1) : null;
  const availability = available > 0 ? round(((available - hours) / available) * 100, 1) : null;
  return [mttr, mtbf, availability];
}

function kpiRegister(input: PackInput): AuditRegister {
  const reg = begin(input, 'kpis');
  const { data, from, to, profile } = input;
  const annual = profile.prodHrsPerDay * profile.workDaysPerYear;
  const fleet = data.machines.filter(isProduction);
  reg.columns = [
    'Machine',
    'Breakdowns',
    'Down (h)',
    'Available (h)',
    'MTTR (h)',
    'MTBF (h)',
    'Availability %',
  ];
  let totalCount = 0;
  let totalHours = 0;
  let totalAvailable = 0;
  for (const m of fleet.sort((a, b) => a.code.localeCompare(b.code))) {
    const mine = data.reports.filter((r) => r.machineId === m.id && inRange(r.date, from, to));
    const hours = mine.reduce((s, r) => s + r.downtimeMin, 0) / 60;
    const available = availableHours(m, annual, from, to);
    totalCount += mine.length;
    totalHours += hours;
    totalAvailable += available;
    reg.rows.push([
      m.code,
      mine.length,
      round(hours, 2),
      round(available, 0),
      ...figures(mine.length, hours, available),
    ]);
  }
  reg.rows.push([
    'Whole plant',
    totalCount,
    round(totalHours, 2),
    round(totalAvailable, 0),
    ...figures(totalCount, totalHours, totalAvailable),
  ]);
  reg.summary = [
    'MTTR is down hours divided by breakdowns. MTBF is (available hours minus down hours) divided by breakdowns.',
    'A machine with no breakdown has no MTTR or MTBF to print: the cell is blank, not zero.',
  ];
  if (annual <= 0)
    reg.gaps.push('The plant has not set its production hours, so available hours are zero');
  if (fleet.length === 0) reg.gaps.push('No CNC production machines are listed');
  return reg;
}

function trendRegister(input: PackInput): AuditRegister {
  const reg = begin(input, 'trend');
  const { data, profile } = input;
  const annual = profile.prodHrsPerDay * profile.workDaysPerYear;
  const fleet = data.machines.filter(isProduction);
  const ids = new Set(fleet.map((m) => m.id));
  reg.columns = ['Month', 'Breakdowns', 'Down (h)', 'MTTR (h)', 'MTBF (h)', 'Availability %'];
  for (const span of monthsBetween(input.from, input.to)) {
    const mine = data.reports.filter(
      (r) => ids.has(r.machineId) && inRange(r.date, span.from, span.to),
    );
    const hours = mine.reduce((s, r) => s + r.downtimeMin, 0) / 60;
    const available = fleet.reduce((s, m) => s + availableHours(m, annual, span.from, span.to), 0);
    const [mttr, mtbf, availability] = figures(mine.length, hours, available);
    reg.rows.push([span.month, mine.length, round(hours, 2), mttr, mtbf, availability]);
  }
  reg.summary = ['A month with no breakdowns prints blank MTTR and MTBF.'];
  return reg;
}

function calibrationRegister(input: PackInput): AuditRegister {
  const reg = begin(input, 'calibration');
  const { data, to } = input;
  const code = new Map(data.machines.map((m) => [m.id, m.code]));
  const lines = data.legal ?? [];
  reg.columns = [
    'Machine',
    'Test or calibration',
    'Last done',
    'Valid until',
    'Certificate no.',
    'Status',
  ];
  reg.rows = lines.map((l) => {
    const due = l.dueOn ?? (l.last ? addMonths(l.last, l.months) : null);
    const status =
      l.last === null
        ? 'No test on record'
        : due !== null && due < to
          ? `Expired before ${to}`
          : 'Valid';
    return [code.get(l.machineId) ?? '-', l.name, l.last, due, l.cert, status];
  });
  reg.summary = [`${countText(lines.length, 'line', 'lines')} in the plant's register`];
  if (lines.length === 0)
    reg.gaps.push('No statutory test or calibration lines are entered in the register');
  const noCert = lines.filter((l) => l.last !== null && !l.cert).length;
  if (noCert > 0)
    reg.gaps.push(`${countText(noCert, 'line has', 'lines have')} no certificate number`);
  return reg;
}

function sparesRegister(input: PackInput): AuditRegister {
  const reg = begin(input, 'spares');
  const spares = [...(input.spares ?? [])].sort((a, b) => a.code.localeCompare(b.code));
  reg.columns = ['Code', 'Spare part', 'Unit', 'Minimum', 'In stock', 'Stock as of', 'Status'];
  reg.rows = spares.map((s) => [
    s.code,
    s.name,
    s.unit,
    s.minQty,
    s.stockNow,
    s.fileAsOf?.slice(0, 10) ?? null,
    s.stockNow === null ? 'No stock figure' : s.low ? 'Below minimum' : 'In stock',
  ]);
  reg.summary = [
    `${countText(spares.length, 'critical spare', 'critical spares')} marked by the plant. Stock is the last stock file less the parts issued since.`,
  ];
  if (spares.length === 0) reg.gaps.push('No spare is marked critical');
  const noMin = spares.filter((s) => s.minQty === null).length;
  if (noMin > 0)
    reg.gaps.push(
      `${countText(noMin, 'critical spare has', 'critical spares have')} no minimum set`,
    );
  const noStock = spares.filter((s) => s.stockNow === null).length;
  if (noStock > 0)
    reg.gaps.push(
      `${countText(noStock, 'critical spare has', 'critical spares have')} no stock figure from a stock file`,
    );
  const low = spares.filter((s) => s.low).length;
  if (low > 0)
    reg.summary.push(
      `${countText(low, 'critical spare is', 'critical spares are')} below the minimum.`,
    );
  return reg;
}

function changeRegister(input: PackInput): AuditRegister {
  const reg = begin(input, 'changes');
  reg.columns = ['When', 'Who', 'What', 'Record'];
  reg.rows = input.changes.map((c) => [c.at, c.who, c.action, c.entity]);
  reg.summary = [
    `${countText(input.changes.length, 'change', 'changes')} recorded in the period. Nobody can edit or delete this log from the app.`,
  ];
  if (input.changes.length === 0) reg.gaps.push('The log holds no changes for this period');
  return reg;
}

export function buildAuditPack(input: PackInput): AuditPack {
  const builders: Record<AuditRegisterId, (i: PackInput) => AuditRegister> = {
    machines: machineList,
    pm: pmRegister,
    breakdowns: breakdownRegister,
    kpis: kpiRegister,
    trend: trendRegister,
    calibration: calibrationRegister,
    spares: sparesRegister,
    changes: changeRegister,
  };
  return {
    tenant: input.tenant,
    from: input.from,
    to: input.to,
    generatedOn: input.generatedOn,
    generatedBy: input.generatedBy,
    registers: AUDIT_REGISTERS.map((id) => builders[id](input)),
    notIncluded: [
      `Targets for MTTR, MTBF and PM compliance, and a review of missed targets (IATF 16949 8.5.1.5): ${PRODUCT_NAME} holds no targets yet, so none are shown against the figures.`,
      `Records ${PRODUCT_NAME} does not hold: the maintenance policy, training records, the management review and any customer-specific requirement. Take these from the plant's own quality system.`,
    ],
  };
}
