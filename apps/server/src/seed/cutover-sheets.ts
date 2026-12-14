import type { MachineSeed } from './cosmos-data.js';

/**
 * The platform's Excel export (Bhavin's "Export all", 21 sheets) as plain rows. Pure: it takes the cells a reader
 * returned, so it needs no file and no database, and the cutover importer and the PM importer read the same rows.
 * A sheet is found by its tab name and its header row by the column names it must carry, never by a row number,
 * so the three title rows above a register do not matter. Every cell arrives as trimmed text; a blank is ''.
 */
export type Cell = string | number | null;
export type Grids = Record<string, Cell[][]>;
export type SheetRow = Record<string, string>;

/** Each tab the export carries and the columns that prove a row is its header. */
export const SHEETS = {
  cnc: { name: 'CNC Machine Master', needs: ['Machine ID', 'Segment', 'Category'] },
  conventional: { name: 'Conventional Machines', needs: ['Machine ID', 'Category'] },
  process: { name: 'Process Machines', needs: ['Machine ID', 'Category'] },
  dg: { name: 'DG Sets', needs: ['DG ID', 'Capacity(KVA)'] },
  utilities: { name: 'Utilities', needs: ['Machine ID', 'Category'] },
  breakdowns: { name: 'Breakdown Log', needs: ['Machine ID', 'Date', 'Record ID', 'Source'] },
  cellMoves: { name: 'Cell Change Log', needs: ['Date', 'Machine ID', 'From Cell', 'To Cell'] },
  pmPlan: { name: 'PM Plan', needs: ['Machine ID', 'Plan date', 'Record ID'] },
  pmReports: { name: 'PM Reports', needs: ['Machine ID', 'Actual date', 'Record ID'] },
  amc: { name: 'AMC & Warranty', needs: ['Machine ID', 'Type', 'Tenure (months)'] },
  legal: { name: 'Legal Compliance', needs: ['Machine ID', 'Test / calibration'] },
  whyWhy: { name: 'Why-Why Analysis', needs: ['Machine ID', 'Problem', 'Why 1'] },
} as const;
export type SheetKey = keyof typeof SHEETS;

const text = (cell: Cell | undefined): string =>
  cell === null || cell === undefined ? '' : String(cell).replace(/\s+/gu, ' ').trim();

/** The sheet's rows keyed by header text, or `null` when the tab or its header row is missing. */
export function readTable(grids: Grids, key: SheetKey): SheetRow[] | null {
  const { name, needs } = SHEETS[key];
  const grid = grids[name];
  if (!grid) return null;
  const at = grid.findIndex((row) => {
    const names = new Set(row.map(text));
    return needs.every((need) => names.has(need));
  });
  if (at < 0) return null;
  const header = (grid[at] ?? []).map(text);
  const rows: SheetRow[] = [];
  for (const cells of grid.slice(at + 1)) {
    if (cells.every((cell) => text(cell) === '')) continue;
    const row: SheetRow = {};
    header.forEach((column, index) => {
      if (column) row[column] = text(cells[index]);
    });
    rows.push(row);
  }
  return rows;
}

/** `DD-MM-YYYY` (the log, the cell moves) or `YYYY-MM-DD` (the registers) as `YYYY-MM-DD`; `null` when neither. */
export function isoDate(value: string): string | null {
  const dmy = /^(\d{2})-(\d{2})-(\d{4})$/.exec(value);
  const iso = dmy ? `${dmy[3]}-${dmy[2]}-${dmy[1]}` : value;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const day = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(day.getTime()) && day.toISOString().slice(0, 10) === iso ? iso : null;
}

const orNull = (value: string | undefined): string | null => (value ? value : null);
const numberOrNull = (value: string | undefined): number | null =>
  value && /^-?\d+(\.\d+)?$/.test(value) ? Number(value) : null;
const wholeOrNull = (value: string | undefined): number | null => {
  const number = numberOrNull(value);
  return number === null ? null : Math.trunc(number);
};

const REGISTERS: Array<{ key: SheetKey; segment: string; id: string }> = [
  { key: 'cnc', segment: 'CNC', id: 'Machine ID' },
  { key: 'conventional', segment: 'Conventional', id: 'Machine ID' },
  { key: 'process', segment: 'Process', id: 'Machine ID' },
  { key: 'dg', segment: 'DG', id: 'DG ID' },
  { key: 'utilities', segment: 'Utility', id: 'Machine ID' },
];

/**
 * The five machine registers as seed machines, by the rules of `registers-to-json.py`: a CNC row whose category is
 * `Robot` is its own segment, a blank is `null`. A code that appears twice is kept once and named in `repeated`.
 */
export function readMachines(grids: Grids): {
  machines: MachineSeed[];
  repeated: string[];
  missing: string[];
} {
  const machines: MachineSeed[] = [];
  const seen = new Set<string>();
  const repeated: string[] = [];
  const missing: string[] = [];
  for (const { key, segment, id } of REGISTERS) {
    const rows = readTable(grids, key);
    if (!rows) {
      missing.push(SHEETS[key].name);
      continue;
    }
    for (const row of rows) {
      const code = row[id];
      if (!code) continue;
      if (seen.has(code)) {
        repeated.push(code);
        continue;
      }
      seen.add(code);
      machines.push({
        code,
        segment: segment === 'CNC' && row.Category === 'Robot' ? 'Robot' : segment,
        category: orNull(row.Category),
        make: orNull(row.Make),
        model: orNull(row.Model),
        serial: orNull(row['Serial No']),
        controller: orNull(row.Controller),
        controllerModel: orNull(row['Ctrl Model']),
        controllerSerial: orNull(row['Ctrl Sr No']),
        year: wholeOrNull(row.Year),
        purchasedOn: isoDate(row['Date of Purchase'] ?? ''),
        powerKw: numberOrNull(row['Power(KVA)']),
        location: orNull(row.Location),
        cell: orNull(row.Cell),
        assetCode: orNull(row['Asset Code']),
        capacityKva: numberOrNull(row['Capacity(KVA)']),
      });
    }
  }
  return { machines, repeated, missing };
}

/** One row of the Breakdown Log. `source` is `Excel` (typed history) or `Phone` (closed on the phone app). */
export interface LogRow {
  recordId: string;
  srNo: number;
  machineId: string;
  /** `DD-MM-YYYY`, as the sheet writes it. */
  date: string;
  shift: string;
  problem: string;
  observedBy: string;
  correctiveAction: string;
  doneBy: string;
  supportedBy: string;
  downMin: number;
  maintCode: string;
  electMech: string;
  spares: string[];
  source: string;
  /** His ticket number (`BD-0035`) and ticket id; blank on a typed row. */
  ticketNo: string;
  ticketId: string;
  responseMin: number | null;
  repairMin: number | null;
  followMin: number | null;
}

const at = (row: SheetRow, column: string): string => row[column] ?? '';
const minutes = (row: SheetRow, column: string): number | null => wholeOrNull(row[column]);

function logRow(row: SheetRow): LogRow {
  return {
    recordId: at(row, 'Record ID'),
    srNo: minutes(row, 'Sr.') ?? 0,
    machineId: at(row, 'Machine ID'),
    date: at(row, 'Date'),
    shift: at(row, 'Shift'),
    problem: at(row, 'Problem Description'),
    observedBy: at(row, 'Observed By'),
    correctiveAction: at(row, 'Corrective Action'),
    doneBy: at(row, 'Done By'),
    supportedBy: at(row, 'Supported By'),
    downMin: Math.max(0, minutes(row, 'Machine downtime (Min)') ?? 0),
    maintCode: at(row, 'Maint Code'),
    electMech: at(row, 'E/M'),
    spares: ['Spare 1', 'Spare 2', 'Spare 3'].map((column) => at(row, column)).filter(Boolean),
    source: at(row, 'Source'),
    ticketNo: at(row, 'Ticket No.'),
    ticketId: at(row, 'Ticket ID'),
    responseMin: minutes(row, 'Response time (Min)'),
    repairMin: minutes(row, 'Repair time (Min)'),
    followMin: minutes(row, 'Follow-up (Min)'),
  };
}

export function readBreakdowns(grids: Grids): LogRow[] | null {
  const rows = readTable(grids, 'breakdowns');
  if (!rows) return null;
  return rows.filter((row) => row['Record ID'] && row['Machine ID']).map(logRow);
}

export interface CellMove {
  recordId: string;
  machineId: string;
  /** `YYYY-MM-DD`, or `null` when the sheet's date cannot be read. */
  date: string | null;
  fromCell: string | null;
  toCell: string | null;
  fromLocation: string | null;
  toLocation: string | null;
}

export function readCellMoves(grids: Grids): CellMove[] | null {
  const rows = readTable(grids, 'cellMoves');
  if (!rows) return null;
  return rows
    .filter((row) => row['Machine ID'])
    .map((row) => ({
      recordId: at(row, 'Record ID'),
      machineId: at(row, 'Machine ID'),
      date: isoDate(at(row, 'Date')),
      fromCell: orNull(row['From Cell']),
      toCell: orNull(row['To Cell']),
      fromLocation: orNull(row['From Location']),
      toLocation: orNull(row['To Location']),
    }));
}

/** Row counts of every tab the export should carry; `null` for a tab that is missing or has no header row. */
export function sheetCounts(grids: Grids): Array<{ name: string; rows: number | null }> {
  return (Object.keys(SHEETS) as SheetKey[]).map((key) => ({
    name: SHEETS[key].name,
    rows: readTable(grids, key)?.length ?? null,
  }));
}
