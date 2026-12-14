import { groupOf, indexBoard, type BoardIndex } from './board.js';
import { overtimeOf, type OvertimeRules } from './overtime.js';
import {
  STANDARD_HOURS,
  agreedHours,
  isStaff,
  mayShare,
  type Placement,
  type RosterBoard,
  type RosterPerson,
  type RosterPosition,
} from './types.js';

export const CHECK_TYPES = [
  'double_booked',
  'runs_two_machines',
  'duplicate_employee_code',
  'same_name',
  'left_but_placed',
  'left_but_leads',
  'more_than_one_shift',
  'hours_beyond_agreed',
  'overtime_over_limit',
  'other_machine_group',
  'no_home_cell',
  'no_employee_code',
  'position_not_linked',
  'machine_listed_twice',
  'cell_differs_from_machine',
  'nobody_placed',
  'over_plan',
  'machine_without_position',
] as const;
export type CheckType = (typeof CHECK_TYPES)[number];
export type CheckSeverity = 'error' | 'warning' | 'info';

/** One finding. It carries ids and numbers only; the screen writes the sentence. */
export interface RosterCheck {
  severity: CheckSeverity;
  type: CheckType;
  personId?: string;
  positionIds?: string[];
  machineId?: string;
  shiftCode?: string;
  /** A count, planned hours, or head count, by type. */
  value?: number;
  /** The agreed hours, the required head count, or the limit, by type. */
  limit?: number;
  text?: string;
}

/** "TC 12", "VC-NEW": a label that reads like a machine number. */
const LOOKS_LIKE_MACHINE = /^[A-Za-z]{1,6}[\s-]?(\d|new)/i;
const nameKey = (name: string): string => name.toLowerCase().replace(/[^a-z]/g, '');

function duplicateChecks(board: RosterBoard, out: RosterCheck[]): void {
  const codes = new Map<string, string[]>();
  const names = new Map<string, string[]>();
  for (const p of board.people) {
    if (p.employeeCode) codes.set(p.employeeCode, [...(codes.get(p.employeeCode) ?? []), p.id]);
    const key = nameKey(p.name);
    if (key) names.set(key, [...(names.get(key) ?? []), p.id]);
  }
  for (const [text, ids] of codes)
    if (ids.length > 1)
      out.push({
        severity: 'error',
        type: 'duplicate_employee_code',
        personId: ids[0]!,
        value: ids.length,
        text,
      });
  for (const ids of names.values())
    if (ids.length > 1)
      out.push({ severity: 'warning', type: 'same_name', personId: ids[0]!, value: ids.length });
}

function leftChecks(
  ix: BoardIndex,
  p: RosterPerson,
  positionIds: string[],
  out: RosterCheck[],
): void {
  if (positionIds.length)
    out.push({ severity: 'error', type: 'left_but_placed', personId: p.id, positionIds });
  if (isStaff(ix.board, p) && p.cell)
    out.push({ severity: 'warning', type: 'left_but_leads', personId: p.id, text: p.cell });
}

function hoursChecks(p: RosterPerson, placed: readonly Placement[], out: RosterCheck[]): void {
  for (const x of placed) {
    const hours = x.hours ?? STANDARD_HOURS;
    if (hours <= STANDARD_HOURS || p.maxShiftHours === null || hours <= agreedHours(p)) continue;
    out.push({
      severity: 'warning',
      type: 'hours_beyond_agreed',
      personId: p.id,
      positionIds: [x.positionId],
      shiftCode: x.shiftCode,
      value: hours,
      limit: agreedHours(p),
    });
  }
}

function personChecks(ix: BoardIndex, p: RosterPerson, out: RosterCheck[]): void {
  const placed = ix.of(p.id).filter((x) => ix.position.get(x.positionId)!.active);
  const positionIds = [...new Set(placed.map((x) => x.positionId))];
  if (!p.active) return leftChecks(ix, p, positionIds, out);
  if (new Set(placed.map((x) => x.shiftCode)).size > 1)
    out.push({ severity: 'warning', type: 'more_than_one_shift', personId: p.id, positionIds });
  hoursChecks(p, placed, out);
  const other = placed.filter((x) => {
    const group = groupOf(ix, ix.position.get(x.positionId)!);
    return p.machineGroup && group && group !== p.machineGroup;
  });
  if (other.length)
    out.push({
      severity: 'warning',
      type: 'other_machine_group',
      personId: p.id,
      positionIds: [...new Set(other.map((x) => x.positionId))],
    });
}

function peopleChecks(ix: BoardIndex, out: RosterCheck[]): void {
  const { board } = ix;
  duplicateChecks(board, out);
  for (const p of board.people) personChecks(ix, p, out);
  const working = board.people.filter((p) => p.active);
  const noCell = working.filter((p) => !isStaff(board, p) && !p.cell).length;
  if (noCell) out.push({ severity: 'info', type: 'no_home_cell', value: noCell });
  const noCode = working.filter((p) => !p.employeeCode).length;
  if (noCode) out.push({ severity: 'info', type: 'no_employee_code', value: noCode });
}

/** Two positions in one shift: fine for a person who agreed to two machines in one cell, an error for anyone else. */
function shiftChecks(ix: BoardIndex, out: RosterCheck[]): void {
  const used = new Map<string, Placement[]>();
  for (const x of ix.board.placements) {
    if (!ix.position.get(x.positionId)?.active) continue;
    const key = `${x.personId}|${x.shiftCode}`;
    used.set(key, [...(used.get(key) ?? []), x]);
  }
  for (const list of used.values()) {
    if (list.length < 2) continue;
    const p = ix.person.get(list[0]!.personId);
    if (!p) continue;
    const positionIds = list.map((x) => x.positionId);
    const agreed = mayShare(
      p,
      positionIds.map((id) => ix.position.get(id)!),
      list.map((x) => x.hours),
    );
    out.push({
      severity: agreed ? 'info' : 'error',
      type: agreed ? 'runs_two_machines' : 'double_booked',
      personId: p.id,
      positionIds,
      shiftCode: list[0]!.shiftCode,
    });
  }
}

function onePositionChecks(ix: BoardIndex, p: RosterPosition, out: RosterCheck[]): void {
  const one = { positionIds: [p.id] };
  if (!p.machineId && p.category === 'operator' && LOOKS_LIKE_MACHINE.test(p.label))
    out.push({ severity: 'warning', type: 'position_not_linked', ...one });
  if (!p.active) return;
  const machine = ix.machine.get(p.machineId ?? '');
  if (machine && !p.cell.split('-').includes(machine.cell ?? ''))
    out.push({
      severity: 'warning',
      type: 'cell_differs_from_machine',
      ...one,
      machineId: machine.id,
    });
  headCountChecks(ix, p, out);
}

function headCountChecks(ix: BoardIndex, p: RosterPosition, out: RosterCheck[]): void {
  const one = { positionIds: [p.id] };
  const counts = ix.spans.map((s) => ({
    shiftCode: s.code,
    value: ix.at(p.id, s.code).length,
    limit: p.required[s.code] ?? 0,
  }));
  if (counts.every((c) => c.value === 0))
    out.push({ severity: 'info', type: 'nobody_placed', ...one });
  for (const c of counts)
    if (c.value > c.limit && c.limit > 0)
      out.push({ severity: 'info', type: 'over_plan', ...one, ...c });
}

function positionChecks(ix: BoardIndex, out: RosterCheck[]): void {
  const { board } = ix;
  const byMachine = new Map<string, string[]>();
  for (const p of board.positions) {
    onePositionChecks(ix, p, out);
    if (p.machineId && p.active)
      byMachine.set(p.machineId, [...(byMachine.get(p.machineId) ?? []), p.id]);
  }
  for (const [machineId, positionIds] of byMachine)
    if (positionIds.length > 1)
      out.push({
        severity: 'warning',
        type: 'machine_listed_twice',
        machineId,
        positionIds,
        value: positionIds.length,
      });
  const have = new Set(board.positions.map((p) => p.machineId));
  for (const m of board.machines)
    if (m.needsPosition && !have.has(m.id))
      out.push({ severity: 'info', type: 'machine_without_position', machineId: m.id });
}

const ORDER: Record<CheckSeverity, number> = { error: 0, warning: 1, info: 2 };

/** Everything on the board somebody should look at, errors first. With `rules`, planned overtime over the limit too. */
export function rosterChecks(board: RosterBoard, rules?: OvertimeRules): RosterCheck[] {
  const ix = indexBoard(board);
  const out: RosterCheck[] = [];
  shiftChecks(ix, out);
  peopleChecks(ix, out);
  positionChecks(ix, out);
  if (rules)
    for (const row of overtimeOf(board, rules))
      if (row.overLimit)
        out.push({
          severity: 'warning',
          type: 'overtime_over_limit',
          personId: row.personId,
          value: row.overtimePerWeek,
          limit: row.weeklyLimit!,
        });
  return out.sort((a, b) => ORDER[a.severity] - ORDER[b.severity]);
}
