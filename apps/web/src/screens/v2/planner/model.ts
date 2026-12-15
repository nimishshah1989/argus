import {
  CHECK_TYPES,
  coveredPercent,
  hoursOf,
  indexBoard,
  mayShare,
  natural,
  overtimeOf,
  positionBars,
  rosterChecks,
  shiftCounts,
  vacancies,
  type BoardIndex,
  type CheckType,
  type OvertimeRow,
  type RosterBoard,
  type RosterCheck,
} from '@uptimo/domain/roster';
import type { PlannerBoardReply, PlannerPerson, PlannerPosition } from '@uptimo/shared';

/**
 * The manpower planner's screens (ADR 0100), as plain data. Every figure comes from `@uptimo/domain/roster`, the
 * same functions the server guards a change with; nothing is counted a second way here.
 */

export type Reply = PlannerBoardReply;

/** The board reply as the rules read it. */
export const toBoard = (reply: Reply): RosterBoard => ({
  shifts: reply.shifts,
  machines: reply.machines,
  positions: reply.positions,
  people: reply.people,
  placements: reply.placements,
  staffRoles: reply.rules.staffRoles,
});

export const overtimeRules = (reply: Reply) => ({
  daysPerWeek: reply.rules.daysPerWeek,
  weeklyLimit: reply.rules.weeklyOvertimeLimit,
});

/** The hours a placement may be planned for: any whole hour the server takes. */
export const HOUR_CHOICES = Array.from({ length: 16 }, (_, i) => i + 1);

export const QUICK = ['all', 'vacancy', 'lastVacant', 'contract', 'double'] as const;
export type Quick = (typeof QUICK)[number];

export interface BoardFilter {
  cell: string;
  category: string;
  team: string;
  quick: Quick;
}
export const NO_FILTER: BoardFilter = { cell: '', category: '', team: '', quick: 'all' };

export interface ShiftTile {
  code: string;
  name: string;
  time: string;
  placed: number;
  need: number;
  vacant: number;
  over: number;
}

export interface Placed {
  personId: string;
  name: string;
  hours: number | null;
  contract: boolean;
  double: boolean;
}

/** One bar on the day's line: a person, or a vacancy (`personId` null) drawn as a red dashed block. */
export interface TimelineBar {
  shiftCode: string;
  personId: string | null;
  name: string;
  /** Minutes after the first shift starts. */
  start: number;
  end: number;
  /** Planned hours of a person; 0 for a vacancy. */
  hours: number;
  /** Past the standard shift: overtime, drawn with a warning badge. */
  over: boolean;
  row: number;
}

export interface PositionRow {
  position: PlannerPosition;
  machineCode: string | null;
  bars: TimelineBar[];
  /** Lines the bars need. */
  lines: number;
  shifts: { code: string; need: number; vacant: number; people: Placed[] }[];
}

/** A shift's band on the ruler, in minutes after the first shift starts. */
export interface RulerBand {
  code: string;
  name: string;
  time: string;
  start: number;
  length: number;
}

export interface BoardModel {
  cells: string[];
  /** The ruler: minutes on the line, the shift bands, and an hour label every two hours from the first start. */
  axis: number;
  bands: RulerBand[];
  ticks: { at: number; label: string }[];
  tiles: ShiftTile[];
  hours: { need: number; planned: number; vacant: number; percent: number };
  people: { placed: number; contract: number; apprentice: number; permanent: number };
  groups: { cell: string; rows: PositionRow[] }[];
}

const byType = (people: readonly PlannerPerson[], type: string) =>
  people.filter((p) => p.employmentType === type).length;

function placedOf(ix: BoardIndex, positionId: string, code: string): Placed[] {
  return ix.at(positionId, code).map((x) => {
    const person = ix.person.get(x.personId) as PlannerPerson | undefined;
    return {
      personId: x.personId,
      name: person?.name ?? '',
      hours: x.hours,
      contract: person?.employmentType === 'contract',
      double: ix.shiftUse(x.personId, code) > 1,
    };
  });
}

function rowOf(ix: BoardIndex, reply: Reply, position: PlannerPosition): PositionRow {
  const machine = reply.machines.find((m) => m.id === position.machineId);
  const { bars, rows } = positionBars(ix, position);
  return {
    position,
    machineCode: machine?.code ?? null,
    lines: rows,
    bars: bars.map((b) => ({
      shiftCode: b.shiftCode,
      personId: b.personId,
      name: b.personId ? (ix.person.get(b.personId)?.name ?? '') : '',
      start: b.start,
      end: b.end,
      hours: b.hours,
      over: b.hours > 8,
      row: b.row,
    })),
    shifts: ix.spans.map((s) => ({
      code: s.code,
      need: position.required[s.code] ?? 0,
      vacant: position.active ? vacancies(ix, position, s.code) : 0,
      people: placedOf(ix, position.id, s.code),
    })),
  };
}

function passes(row: PositionRow, quick: Quick): boolean {
  if (quick === 'vacancy') return row.shifts.some((s) => s.vacant > 0);
  if (quick === 'lastVacant') return (row.shifts.at(-1)?.vacant ?? 0) > 0;
  if (quick === 'contract') return row.shifts.some((s) => s.people.some((p) => p.contract));
  if (quick === 'double') return row.shifts.some((s) => s.people.some((p) => p.double));
  return true;
}

const shown = (p: PlannerPosition, f: BoardFilter) =>
  (!f.cell || p.cell === f.cell) &&
  (!f.category || p.category === f.category) &&
  (!f.team || p.team === f.team);

/** The Board tab: his three shift tiles, people placed, machine hours, then every position by cell. */
export function boardModel(reply: Reply, filter: BoardFilter = NO_FILTER): BoardModel {
  const board = toBoard(reply);
  const ix = indexBoard(board);
  const positions = reply.positions.filter((p) => shown(p, filter));
  const counts = shiftCounts(ix, positions);
  const hours = hoursOf(ix, positions);
  const placedIds = new Set(
    positions.flatMap((p) => ix.spans.flatMap((s) => ix.at(p.id, s.code).map((x) => x.personId))),
  );
  const placed = reply.people.filter((p) => placedIds.has(p.id));
  const rows = positions.map((p) => rowOf(ix, reply, p)).filter((r) => passes(r, filter.quick));
  const cells = [...new Set(reply.positions.map((p) => p.cell))].sort(natural);
  const first = (reply.shifts[0]?.startsAt ?? '00:00')
    .split(':')
    .reduce((total, part) => total * 60 + Number(part), 0);
  const clock = (min: number) => {
    const m = (first + min) % 1440;
    return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  };
  const axis = Math.max(60, ix.axis);
  return {
    cells,
    axis,
    bands: ix.spans.map((s, i) => ({
      code: s.code,
      name: reply.shifts[i]?.name ?? s.code,
      time: `${reply.shifts[i]?.startsAt ?? ''} – ${reply.shifts[i]?.endsAt ?? ''}`,
      start: s.start,
      length: Math.min(s.length, axis - s.start),
    })),
    ticks: Array.from({ length: Math.floor(axis / 120) + 1 }, (_, i) => ({
      at: i * 120,
      label: clock(i * 120),
    })),
    tiles: ix.spans.map((s, i) => ({
      code: s.code,
      name: reply.shifts[i]?.name ?? s.code,
      time: `${reply.shifts[i]?.startsAt ?? ''} – ${reply.shifts[i]?.endsAt ?? ''}`,
      placed: counts[i]!.placed,
      need: counts[i]!.need,
      vacant: counts[i]!.vacant,
      over: counts[i]!.over,
    })),
    hours: { ...hours, percent: coveredPercent(hours) },
    people: {
      placed: placed.length,
      contract: byType(placed, 'contract'),
      apprentice: byType(placed, 'apprentice'),
      permanent: byType(placed, 'permanent'),
    },
    groups: cells
      .map((cell) => ({ cell, rows: rows.filter((r) => r.position.cell === cell) }))
      .filter((g) => g.rows.length > 0),
  };
}

/**
 * Who can be put on a position in a shift: people who have not left and either stand nowhere in that shift or agreed
 * to a second position there. Their own cell and machine group come first, as his picker lists them.
 */
export function candidates(reply: Reply, positionId: string, shiftCode: string): PlannerPerson[] {
  const board = toBoard(reply);
  const ix = indexBoard(board);
  const position = ix.position.get(positionId);
  if (!position) return [];
  const fits = (p: PlannerPerson): boolean => {
    if (!p.active || ix.at(positionId, shiftCode).some((x) => x.personId === p.id)) return false;
    const held = ix
      .of(p.id)
      .filter((x) => x.shiftCode === shiftCode && ix.position.get(x.positionId)!.active);
    const positions = [...held.map((x) => ix.position.get(x.positionId)!), position];
    return mayShare(p, positions, [...held.map((x) => x.hours), null]);
  };
  const rank = (p: PlannerPerson) =>
    (p.cell === position.cell ? 0 : 2) + (p.machineGroup === position.machineGroup ? 0 : 1);
  return reply.people
    .filter((p) => p.team === position.team && fits(p))
    .sort((a, b) => rank(a) - rank(b) || natural(a.name, b.name));
}

export interface CheckGroup {
  type: CheckType;
  severity: RosterCheck['severity'];
  items: RosterCheck[];
}

/** The Checks tab: every check that found something, errors first, in his order within a severity. */
export function checkGroups(reply: Reply): CheckGroup[] {
  const found = rosterChecks(toBoard(reply), overtimeRules(reply));
  return CHECK_TYPES.map((type) => {
    const items = found.filter((c) => c.type === type);
    return { type, severity: items[0]?.severity ?? 'info', items };
  })
    .filter((g) => g.items.length > 0)
    .sort((a, b) => RANK[a.severity] - RANK[b.severity]);
}
const RANK = { error: 0, warning: 1, info: 2 } as const;

/** Planned overtime, the most first: his "long shifts" list with the week's total and the team's limit beside it. */
export function overtimeRows(reply: Reply): (OvertimeRow & { name: string })[] {
  const names = new Map(reply.people.map((p) => [p.id, p.name]));
  return overtimeOf(toBoard(reply), overtimeRules(reply))
    .map((row) => ({ ...row, name: names.get(row.personId) ?? '' }))
    .sort((a, b) => b.overtimePerWeek - a.overtimePerWeek || natural(a.name, b.name));
}

/** What a check points at, in words a person can find on the board. */
export function checkSubject(reply: Reply, check: RosterCheck): string {
  const person = reply.people.find((p) => p.id === check.personId)?.name;
  const positions = (check.positionIds ?? [])
    .map((id) => reply.positions.find((p) => p.id === id))
    .filter((p) => p !== undefined)
    .map((p) => `${p.cell} · ${p.label}`);
  const machine = reply.machines.find((m) => m.id === check.machineId)?.code;
  return [person, machine, ...positions, check.text].filter(Boolean).join(' · ');
}
