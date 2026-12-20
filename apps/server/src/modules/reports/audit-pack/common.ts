import type { EngineData } from '@uptimo/domain';
import type { ExportPmReport } from '@uptimo/domain';
import { addDays, type AuditForm, type AuditForms, type AuditRegisterId } from '@uptimo/shared';

export type Cell = string | number | null;

export interface ChangeEntry {
  /** The plant's date and time, printed as it is. */
  at: string;
  who: string;
  action: string;
  entity: string;
}

/** A critical spare as the register needs it: what it is, its minimum, and the stock the plant holds. */
export interface CriticalSpare {
  code: string;
  name: string;
  unit: string;
  minQty: number | null;
  stockNow: number | null;
  fileAsOf: string | null;
  low: boolean;
}

export interface PackInput {
  tenant: string;
  from: string;
  to: string;
  generatedOn: string;
  generatedBy: string;
  data: EngineData;
  profile: { prodHrsPerDay: number; workDaysPerYear: number };
  forms: AuditForms;
  pmReports: readonly ExportPmReport[];
  changes: readonly ChangeEntry[];
  /** The plant's critical spares; left out, the register reports that none are listed. */
  spares?: readonly CriticalSpare[];
}

export interface AuditRegister {
  id: AuditRegisterId;
  title: string;
  /** The standard clauses this register is evidence for; the page says they are a guide, not a certification. */
  clauses: string;
  header: AuditForm;
  /** Header fields the plant has not set, by label. */
  headerMissing: string[];
  columns: string[];
  rows: Cell[][];
  summary: string[];
  gaps: string[];
  /** The one figure a register leads with, when it has one (PM compliance, in percent); null when none was due. */
  figure?: number | null;
}

export interface AuditPack {
  tenant: string;
  from: string;
  to: string;
  generatedOn: string;
  generatedBy: string;
  registers: AuditRegister[];
  /** Things the pack cannot show at all yet, separate from per-register gaps. */
  notIncluded: string[];
}

const TITLES: Record<AuditRegisterId, { title: string; clauses: string }> = {
  machines: {
    title: 'List of machinery and utilities',
    clauses: 'ISO 9001 7.1.3 (infrastructure); IATF 16949 8.5.1.5 (process equipment)',
  },
  pm: {
    title: 'Preventive maintenance: plan against done',
    clauses: 'ISO 9001 7.1.3; IATF 16949 8.5.1.5 (maintenance methods, PM compliance)',
  },
  breakdowns: {
    title: 'Breakdown history',
    clauses: 'ISO 9001 7.1.3, 10.2 (corrective action); IATF 16949 8.5.1.5',
  },
  kpis: {
    title: 'Maintenance objectives by machine: MTTR, MTBF, availability',
    clauses: 'IATF 16949 8.5.1.5 (maintenance objectives); ISO 9001 9.1.1',
  },
  trend: {
    title: 'Maintenance objectives by month',
    clauses: 'IATF 16949 8.5.1.5 (review of objectives, improvement); ISO 9001 9.1.3',
  },
  calibration: {
    title: 'Statutory tests and calibration',
    clauses: 'ISO 9001 7.1.5 (monitoring and measuring resources)',
  },
  spares: {
    title: 'Critical spare parts and stock',
    clauses: 'IATF 16949 8.5.1.5 (availability of replacement parts for key process equipment)',
  },
  changes: {
    title: 'Record of changes',
    clauses: 'ISO 9001 7.5.3 (control of documented information)',
  },
};

/** The header fields an auditor expects on every register; the document title is optional (the register has its own). */
const HEADER_LABELS: Record<Exclude<keyof AuditForm, 'title'>, string> = {
  formNo: 'Form no.',
  revision: 'Revision',
  revisionDate: 'Revision date',
  preparedBy: 'Prepared by',
  approvedBy: 'Approved by',
};

export const round = (value: number, places: number): number => {
  const f = 10 ** places;
  return Math.round(value * f) / f;
};

export const inRange = (day: string, from: string, to: string): boolean => day >= from && day <= to;

/** `YYYY-MM-DD` plus whole months, clamped to the month's last day. */
export function addMonths(day: string, months: number): string {
  const [y = 0, m = 1, d = 1] = day.split('-').map(Number);
  const index = y * 12 + (m - 1) + months;
  const year = Math.floor(index / 12);
  const month = (index % 12) + 1;
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${year}-${pad(month)}-${pad(Math.min(d, last))}`;
}

export function monthsBetween(
  from: string,
  to: string,
): { month: string; from: string; to: string }[] {
  const out: { month: string; from: string; to: string }[] = [];
  let cursor = `${from.slice(0, 7)}-01`;
  while (cursor.slice(0, 7) <= to.slice(0, 7)) {
    const end = addDays(addMonths(cursor, 1), -1);
    out.push({
      month: cursor.slice(0, 7),
      from: cursor > from ? cursor : from,
      to: end < to ? end : to,
    });
    cursor = addMonths(cursor, 1);
  }
  return out;
}

export function begin(input: PackInput, id: AuditRegisterId): AuditRegister {
  const header = input.forms[id] ?? {};
  const headerMissing = (Object.keys(HEADER_LABELS) as (keyof typeof HEADER_LABELS)[])
    .filter((key) => !header[key])
    .map((key) => HEADER_LABELS[key]);
  return {
    id,
    ...TITLES[id],
    // The plant's own document title, where set, heads the printed register (Bhaven's review row 24).
    ...(header.title ? { title: header.title } : {}),
    header,
    headerMissing,
    columns: [],
    rows: [],
    summary: [],
    gaps: [],
  };
}

export const countText = (n: number, one: string, many: string): string =>
  `${n} ${n === 1 ? one : many}`;
