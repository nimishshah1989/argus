import {
  groupOf,
  hoursOf,
  indexBoard,
  rotatingSpans,
  shiftCounts,
  type BoardIndex,
  type Hours,
} from './board.js';
import {
  STANDARD_HOURS,
  agreedHours,
  type RosterBoard,
  type RosterPerson,
  type RosterPosition,
} from './types.js';

export interface CellHours {
  need: number;
  planned: number;
  vacant: number;
  people: number;
}
export interface GroupGap {
  cell: string;
  group: string;
  positions: number;
  need: number;
  vacant: number;
}

export interface PlanMetrics {
  hours: Hours;
  /** Vacant positions per shift, in shift order, over every post that is not staff. */
  vacantPositions: number[];
  people: number;
  peopleLastShift: number;
  /** People of a cell and a group who stand nowhere. */
  available: number;
  hoursPerPerson: number;
  /** Placements longer than the standard shift. */
  stretches: number;
  /** Placements longer than the person agreed to. */
  beyondAgreed: number;
  /** Person-shifts on more than one position. */
  twoMachineShifts: number;
  /** Placements on a position of another machine group than the person's. */
  otherGroup: number;
  byCell: Record<string, CellHours>;
  byGroup: GroupGap[];
}

interface Tally {
  people: Set<string>;
  lastShift: Set<string>;
  cellPeople: Map<string, Set<string>>;
  total: number;
  stretches: number;
  beyondAgreed: number;
  otherGroup: number;
}

/** Counts the people standing on one post into the tally. */
function tallyPost(ix: BoardIndex, p: RosterPosition, group: string, t: Tally): void {
  // The night shift: the last one the roster turns through, never a General shift listed after it.
  const last = rotatingSpans(ix.spans).at(-1)?.code;
  for (const s of ix.spans)
    for (const x of ix.at(p.id, s.code)) {
      const person = ix.person.get(x.personId);
      if (!person) continue;
      t.people.add(person.id);
      t.cellPeople.set(p.cell, (t.cellPeople.get(p.cell) ?? new Set()).add(person.id));
      if (s.code === last) t.lastShift.add(person.id);
      tallyHours(x.hours ?? STANDARD_HOURS, person, group, t);
    }
}

function tallyHours(hours: number, person: RosterPerson, group: string, t: Tally): void {
  t.total += hours;
  if (hours > STANDARD_HOURS) t.stretches++;
  if (hours > agreedHours(person)) t.beyondAgreed++;
  if (person.machineGroup && group && person.machineGroup !== group) t.otherGroup++;
}

function twoMachineShifts(ix: BoardIndex): number {
  let n = 0;
  for (const id of new Set(ix.board.placements.map((p) => p.personId)))
    n += ix.spans.filter((s) => ix.shiftUse(id, s.code) > 1).length;
  return n;
}

/** The planner's own totals for one set of placements on a board: what "Board now" and "Smart plan" compare. */
export function planMetrics(board: RosterBoard, placements = board.placements): PlanMetrics {
  const ix = indexBoard(board, placements);
  const active = board.positions.filter((p) => p.active);
  const posts = active.filter((p) => p.category !== 'staff');
  const t: Tally = {
    people: new Set(),
    lastShift: new Set(),
    cellPeople: new Map(),
    total: 0,
    stretches: 0,
    beyondAgreed: 0,
    otherGroup: 0,
  };
  const byCell: Record<string, CellHours> = {};
  const groups = new Map<string, GroupGap>();
  for (const p of posts) {
    const group = groupOf(ix, p);
    const h = hoursOf(ix, [p], [p.category]);
    const cell = (byCell[p.cell] ??= { need: 0, planned: 0, vacant: 0, people: 0 });
    cell.need += h.need;
    cell.planned += h.planned;
    cell.vacant += h.vacant;
    const key = `${p.cell}|${group}`;
    const g = groups.get(key) ?? { cell: p.cell, group, positions: 0, need: 0, vacant: 0 };
    groups.set(key, {
      ...g,
      positions: g.positions + 1,
      need: g.need + h.need,
      vacant: g.vacant + h.vacant,
    });
    tallyPost(ix, p, group, t);
  }
  for (const [cell, set] of t.cellPeople) byCell[cell]!.people = set.size;
  return {
    hours: hoursOf(ix, active),
    vacantPositions: shiftCounts(ix, posts).map((c) => c.vacant),
    people: t.people.size,
    peopleLastShift: t.lastShift.size,
    available: board.people.filter(
      (p) => p.active && p.cell && p.machineGroup && !t.people.has(p.id),
    ).length,
    hoursPerPerson: t.people.size ? t.total / t.people.size : 0,
    stretches: t.stretches,
    beyondAgreed: t.beyondAgreed,
    twoMachineShifts: twoMachineShifts(ix),
    otherGroup: t.otherGroup,
    byCell,
    byGroup: [...groups.values()],
  };
}
