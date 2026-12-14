import { breakdownLogExport, type SyntheticExport } from './breakdown-log-export.js';
import type { MachineSeed } from './cosmos-data.js';
import { phoneExport } from './cutover-phone.js';
import {
  readBreakdowns,
  readCellMoves,
  readMachines,
  sheetCounts,
  type CellMove,
  type Grids,
  type LogRow,
} from './cutover-sheets.js';

/**
 * The cutover load, decided before anything is written: the workbook against what the plant holds. Pure, so the dry
 * run and the real run print the same plan. Add-only: a machine, a cell move, a typed log row or a phone ticket is
 * added when the plant has none under the same key, and is left alone when it has one. Keys: the machine code; a
 * move's machine, day and cells; a typed row's record id; a phone ticket's number (his `BD-…`) or record id.
 */
export interface Held {
  machines: ReadonlyArray<{ code: string; cell: string | null; location: string | null }>;
  moves: ReadonlyArray<{
    code: string;
    day: string;
    fromCell: string | null;
    toCell: string | null;
  }>;
  /** Source ids of imported rows that still have their ticket. */
  sourceRefs: ReadonlySet<string>;
  /** Every ticket number and its status. */
  tickets: ReadonlyMap<string, string>;
}

export interface CutoverPlan {
  sheets: Array<{ name: string; rows: number | null }>;
  machines: {
    inExport: number;
    held: number;
    add: MachineSeed[];
    /** Held machines whose cell or location differs from the workbook's: set to the workbook's. */
    cells: Array<{ code: string; cell: string | null; location: string | null }>;
    /** On the plant, not in the workbook: left alone, listed. */
    extra: string[];
    repeated: string[];
  };
  moves: { inExport: number; held: number; add: CellMove[]; unreadable: string[] };
  typed: { rows: number; held: number; add: LogRow[]; unknownMachine: string[] };
  phone: {
    rows: number;
    tickets: number;
    held: number;
    /** The first log row of each ticket to add. */
    add: LogRow[];
    /** Log rows after a ticket's first, among the tickets to add: a ticket holds one report, so these are not loaded. */
    extraRows: number;
    /** Tickets to add whose follow-up minutes are not carried (they need the ticket's events). */
    followUps: number;
    /** Open on the plant, closed in the workbook: not edited, listed. */
    stale: string[];
    /** Ticket numbers that carry two or more log rows. */
    repeated: string[];
    unknownMachine: string[];
  };
}

const moveKey = (code: string, day: string, from: string | null, to: string | null): string =>
  [code, day, from ?? '', to ?? ''].join('|');
const OPEN = new Set(['open', 'working', 'waiting']);

function planMachines(grids: Grids, held: Held): CutoverPlan['machines'] {
  const { machines, repeated } = readMachines(grids);
  const have = new Map(held.machines.map((machine) => [machine.code, machine]));
  const inExport = new Set(machines.map((machine) => machine.code));
  const cells = machines
    .filter((machine) => {
      const mine = have.get(machine.code);
      return mine && (mine.cell !== machine.cell || mine.location !== machine.location);
    })
    .map(({ code, cell, location }) => ({ code, cell, location }));
  return {
    inExport: machines.length,
    held: machines.filter((machine) => have.has(machine.code)).length,
    add: machines.filter((machine) => !have.has(machine.code)),
    cells,
    extra: held.machines.map((machine) => machine.code).filter((code) => !inExport.has(code)),
    repeated,
  };
}

function planMoves(grids: Grids, held: Held, known: ReadonlySet<string>): CutoverPlan['moves'] {
  const moves = readCellMoves(grids) ?? [];
  const have = new Set(held.moves.map((m) => moveKey(m.code, m.day, m.fromCell, m.toCell)));
  const readable = moves.filter((move) => move.date !== null && known.has(move.machineId));
  const isHeld = (move: CellMove): boolean =>
    have.has(moveKey(move.machineId, move.date as string, move.fromCell, move.toCell));
  return {
    inExport: moves.length,
    held: readable.filter(isHeld).length,
    add: readable.filter((move) => !isHeld(move)),
    unreadable: moves.filter((move) => !readable.includes(move)).map((move) => move.recordId),
  };
}

function planPhone(rows: LogRow[], held: Held, known: ReadonlySet<string>): CutoverPlan['phone'] {
  const byTicket = new Map<string, LogRow[]>();
  for (const row of rows) byTicket.set(row.ticketNo, [...(byTicket.get(row.ticketNo) ?? []), row]);
  const groups = [...byTicket.values()];
  const isHeld = (group: LogRow[]): boolean =>
    held.tickets.has(group[0]?.ticketNo ?? '') ||
    group.some((row) => held.sourceRefs.has(row.recordId));
  const fresh = groups.filter((group) => !isHeld(group));
  const loadable = fresh.filter((group) => known.has(group[0]?.machineId ?? ''));
  const add = loadable.map((group) => group[0] as LogRow);
  return {
    rows: rows.length,
    tickets: groups.length,
    held: groups.length - fresh.length,
    add,
    extraRows: loadable.reduce((sum, group) => sum + group.length - 1, 0),
    followUps: add.filter((row) => (row.followMin ?? 0) > 0).length,
    stale: [...byTicket.keys()].filter((ref) => OPEN.has(held.tickets.get(ref) ?? '')).sort(),
    repeated: groups
      .filter((group) => group.length > 1)
      .map((group) => group[0]?.ticketNo ?? '')
      .sort(),
    unknownMachine: fresh
      .filter((group) => !loadable.includes(group))
      .map((group) => group[0]?.ticketNo ?? ''),
  };
}

export function planCutover(grids: Grids, held: Held): CutoverPlan {
  const machines = planMachines(grids, held);
  const known = new Set([...held.machines, ...machines.add].map((machine) => machine.code));
  const log = readBreakdowns(grids) ?? [];
  const phoneRows = log.filter((row) => row.ticketNo !== '');
  const typedRows = log.filter((row) => row.ticketNo === '');
  const fresh = typedRows.filter((row) => !held.sourceRefs.has(row.recordId));
  return {
    sheets: sheetCounts(grids),
    machines,
    moves: planMoves(grids, held, known),
    typed: {
      rows: typedRows.length,
      held: typedRows.length - fresh.length,
      add: fresh.filter((row) => known.has(row.machineId)),
      unknownMachine: fresh.filter((row) => !known.has(row.machineId)).map((row) => row.recordId),
    },
    phone: planPhone(phoneRows, held, known),
  };
}

/** The typed rows to add, in the contract the history load already uses (same record ids, same `BD-9…` numbers). */
export function typedExport(plan: CutoverPlan, held: Held): SyntheticExport {
  const breakdowns = plan.typed.add.map((row) => ({
    id: row.recordId,
    machineId: row.machineId,
    date: row.date,
    shift: row.shift,
    problem: row.problem,
    observedBy: row.observedBy,
    correctiveAction: row.correctiveAction,
    doneBy: row.doneBy,
    supportedBy: row.supportedBy,
    downMin: row.downMin,
    respMin: row.responseMin ?? 0,
    maintCode: row.maintCode,
    electMech: row.electMech,
    spare1: row.spares[0] ?? '',
    spare2: row.spares[1] ?? '',
    spare3: row.spares[2] ?? '',
    srNo: Math.max(1, row.srNo),
  }));
  return breakdownLogExport({ breakdowns }, new Set(held.tickets.keys()));
}

/** The phone tickets to add; the maintenance-code aliases are the typed log's. */
export function phoneTickets(plan: CutoverPlan, held: Held): SyntheticExport {
  const { maintenanceCodes } = typedExport(
    { ...plan, typed: { ...plan.typed, add: [] } },
    held,
  ).aliases;
  return phoneExport(plan.phone.add, maintenanceCodes);
}

const list = (items: readonly string[]): string =>
  items.length ? ` (${items.slice(0, 40).join(', ')}${items.length > 40 ? ', …' : ''})` : '';

/** The reconciliation report: counts, machine codes, record ids and ticket numbers only, never a row's text. */
export function reportLines(plan: CutoverPlan): string[] {
  const { machines, moves, typed, phone } = plan;
  return [
    ...plan.sheets.map(
      (sheet) => `sheet ${sheet.name}: ${sheet.rows === null ? 'MISSING' : `${sheet.rows} rows`}`,
    ),
    `machines: ${machines.inExport} in the workbook; ${machines.held} already held; ${machines.add.length} to add` +
      list(machines.add.map((machine) => machine.code)),
    `machine cells: ${machines.cells.length} to set to the workbook's cell or location` +
      list(machines.cells.map((machine) => machine.code)),
    `machines on the plant but not in the workbook: ${machines.extra.length}` +
      list(machines.extra),
    `machine codes repeated in the workbook: ${machines.repeated.length}` + list(machines.repeated),
    `cell moves: ${moves.inExport} in the workbook; ${moves.held} already held; ${moves.add.length} to add; ` +
      `${moves.unreadable.length} unreadable` +
      list(moves.unreadable),
    `typed breakdown rows: ${typed.rows} in the workbook; ${typed.held} already held; ${typed.add.length} to add; ` +
      `${typed.unknownMachine.length} name no machine` +
      list(typed.unknownMachine),
    `phone breakdown rows: ${phone.rows} rows = ${phone.tickets} tickets; ${phone.held} already held; ` +
      `${phone.add.length} to add; ${phone.unknownMachine.length} name no machine` +
      list(phone.unknownMachine),
    `phone tickets with two or more rows: ${phone.repeated.length}` + list(phone.repeated),
    `phone log rows not loaded because their ticket already has its one report: ${phone.extraRows}`,
    `phone tickets whose follow-up minutes are not carried (they need the ticket's events): ${phone.followUps}`,
    `phone tickets open here but closed in the workbook (not edited): ${phone.stale.length}` +
      list(phone.stale),
    'not loaded by this command: PM Plan and PM Reports (the PM importer), AMC & Warranty, Legal Compliance, ' +
      'Why-Why Analysis, Settings, App Settings, Analytics 1-4',
  ];
}

/** True when a second run would write nothing. */
export function nothingToAdd(plan: CutoverPlan): boolean {
  return (
    plan.machines.add.length + plan.machines.cells.length + plan.moves.add.length === 0 &&
    plan.typed.add.length + plan.phone.add.length === 0
  );
}
