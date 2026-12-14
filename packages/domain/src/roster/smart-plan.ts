import { cellsOf, groupOf, indexBoard, type BoardIndex } from './board.js';
import {
  STANDARD_HOURS,
  agreedHours,
  natural,
  runsTwoMachines,
  type Placement,
  type RosterBoard,
  type RosterPerson,
  type RosterPosition,
} from './types.js';

export interface SmartPlanOptions {
  /** Two people who agreed to 12h cover a machine for the whole day instead of three. */
  longPairs: boolean;
  /** A person who agreed to two machines covers two machines at one location in the same shift. */
  twoMachines: boolean;
}

export interface SmartPlan {
  placements: Placement[];
  /** People of the right cell and group the plan had no position for. */
  surplus: { personId: string; cell: string; group: string }[];
  options: SmartPlanOptions;
}

const LONG_HOURS = 12;

interface Lane {
  position: RosterPosition;
  k: number;
  needs: string[];
  location: string;
}
interface Unit {
  positions: RosterPosition[];
  lanes: Lane[];
  needs: string[];
  pair: boolean;
  done: boolean;
  covered: Set<string>;
}

const isPlanned = (p: RosterPosition): boolean =>
  p.active && p.category !== 'staff' && Object.values(p.required).some((n) => n > 0);

function lanesOf(ix: BoardIndex, positions: readonly RosterPosition[]): Lane[] {
  const codes = ix.spans.map((s) => s.code);
  return positions.flatMap((position) => {
    const most = Math.max(0, ...codes.map((c) => position.required[c] ?? 0));
    const location = ix.machine.get(position.machineId ?? '')?.location ?? '';
    return Array.from({ length: most }, (_, k) => ({
      position,
      k,
      needs: codes.filter((c) => (position.required[c] ?? 0) > k),
      location,
    }));
  });
}

/** Lanes two by two where they stand at one location and need the same shifts; the rest stay single. */
function unitsOf(lanes: readonly Lane[], pairUp: boolean): Unit[] {
  const units: Unit[] = [];
  const taken = new Set<number>();
  const unit = (ls: Lane[], pair: boolean): Unit => ({
    lanes: ls,
    positions: ls.map((l) => l.position),
    needs: ls[0]!.needs,
    pair,
    done: false,
    covered: new Set(),
  });
  if (pairUp) {
    const by = new Map<string, number[]>();
    lanes.forEach((l, i) => {
      if (!l.location) return;
      const key = `${l.location}|${l.k}|${l.needs.join(',')}`;
      by.set(key, [...(by.get(key) ?? []), i]);
    });
    for (const ix of by.values())
      for (let i = 0; i + 1 < ix.length; i += 2) {
        units.push(unit([lanes[ix[i]!]!, lanes[ix[i + 1]!]!], true));
        taken.add(ix[i]!).add(ix[i + 1]!);
      }
  }
  lanes.forEach((l, i) => {
    if (!taken.has(i)) units.push(unit([l], false));
  });
  return units;
}

interface Planner {
  ix: BoardIndex;
  codes: string[];
  options: SmartPlanOptions;
  used: Set<string>;
  put(
    positions: readonly RosterPosition[],
    shiftCode: string,
    person: RosterPerson,
    hours: number,
  ): void;
  /** The person of `from` who already stands closest to these positions in that shift. */
  best(
    from: readonly RosterPerson[],
    positions: readonly RosterPosition[],
    shiftCode: string,
  ): RosterPerson;
}
type Free = (ok: (p: RosterPerson) => boolean) => RosterPerson[];

/** Step A: two people who agreed to 12h cover a whole day; shared units first, and only by people who agreed to both. */
function planLongPairs(pl: Planner, units: readonly Unit[], free: Free): void {
  const [first, second] = pl.codes;
  if (!pl.options.longPairs || first === undefined || second === undefined) return;
  for (const pairPass of [true, false])
    for (const u of units) {
      if (u.pair !== pairPass || u.needs.length !== pl.codes.length || u.done) continue;
      const can = free(
        (p) => agreedHours(p) >= LONG_HOURS && (!pairPass || p.twoMachines === 'long'),
      );
      if (can.length < 2) continue;
      const one = pl.best(can, u.positions, first);
      const two = pl.best(
        can.filter((p) => p !== one),
        u.positions,
        second,
      );
      pl.put(u.positions, first, one, LONG_HOURS);
      pl.put(u.positions, second, two, LONG_HOURS);
      u.done = true;
      u.covered = new Set(pl.codes);
    }
}

/** Step B1: one person on the two machines of a shared unit, in standard shifts. */
function planShared(pl: Planner, units: readonly Unit[], free: Free): void {
  for (const u of units) {
    if (!u.pair || u.done) continue;
    for (const c of u.needs) {
      const can = free(runsTwoMachines);
      if (!can.length) continue;
      pl.put(u.positions, c, pl.best(can, u.positions, c), STANDARD_HOURS);
      u.covered.add(c);
    }
  }
}

/** Step B2: single machines shift by shift; a shared unit nobody could share falls back to one person per machine. */
function planSingles(pl: Planner, units: readonly Unit[], free: Free): void {
  const one = (where: readonly RosterPosition[], c: string): boolean => {
    const can = free(() => true);
    if (can.length) pl.put(where, c, pl.best(can, where, c), STANDARD_HOURS);
    return can.length > 0;
  };
  for (const c of pl.codes)
    for (const u of units) {
      if (!u.needs.includes(c) || u.covered.has(c)) continue;
      if (u.pair) {
        for (const lane of u.lanes) one([lane.position], c);
        u.covered.add(c);
      } else if (one(u.positions, c)) u.covered.add(c);
    }
}

/** The positions of one cell that the plan fills, by machine group. */
function groupsOf(ix: BoardIndex, cell: string): Map<string, RosterPosition[]> {
  const groups = new Map<string, RosterPosition[]>();
  const location = (p: RosterPosition): string => ix.machine.get(p.machineId ?? '')?.location ?? '';
  for (const p of ix.board.positions) {
    if (p.cell !== cell || !isPlanned(p)) continue;
    const g = groupOf(ix, p);
    groups.set(g, [...(groups.get(g) ?? []), p]);
  }
  for (const list of groups.values())
    list.sort((a, b) => natural(location(a), location(b)) || natural(a.label, b.label));
  return groups;
}

function planner(ix: BoardIndex, options: SmartPlanOptions, add: (p: Placement) => void): Planner {
  const codes = ix.spans.map((s) => s.code);
  const now = new Map<string, Set<string>>();
  for (const p of ix.board.placements)
    now.set(p.personId, (now.get(p.personId) ?? new Set()).add(`${p.positionId}|${p.shiftCode}`));
  const used = new Set<string>();
  /** 3 for standing on the same position in the same shift, 1 for each shift on the same position. */
  const score = (
    person: RosterPerson,
    positions: readonly RosterPosition[],
    shiftCode: string,
  ): number => {
    const at = now.get(person.id);
    if (!at) return 0;
    let x = 0;
    for (const p of positions) {
      if (at.has(`${p.id}|${shiftCode}`)) x += 3;
      x += codes.filter((c) => at.has(`${p.id}|${c}`)).length;
    }
    return x;
  };
  return {
    ix,
    codes,
    options,
    used,
    put(positions, shiftCode, person, hours) {
      for (const p of positions)
        add({
          positionId: p.id,
          shiftCode,
          personId: person.id,
          hours: hours > STANDARD_HOURS ? hours : null,
        });
      used.add(person.id);
    },
    best: (from, positions, shiftCode) =>
      [...from].sort((a, b) => score(b, positions, shiftCode) - score(a, positions, shiftCode))[0]!,
  };
}

/**
 * An automatic plan that keeps everyone in their own cell and machine group, and prefers the person who already
 * stands there. Staff posts and positions that need nobody keep their people. It changes nothing: the caller applies
 * `placements` to the board.
 */
export function smartPlan(board: RosterBoard, options: SmartPlanOptions): SmartPlan {
  const ix = indexBoard(board);
  const cells = new Map<string, Placement[]>();
  const add = (p: Placement): void => {
    const key = `${p.positionId}|${p.shiftCode}`;
    cells.set(key, [...(cells.get(key) ?? []), p]);
  };
  const pl = planner(ix, options, add);
  for (const p of board.positions)
    if (!isPlanned(p)) for (const c of pl.codes) ix.at(p.id, c).forEach(add);
  const surplus: SmartPlan['surplus'] = [];
  for (const cell of cellsOf(board)) {
    const groups = groupsOf(ix, cell);
    for (const group of [...groups.keys()].sort(natural)) {
      const pool = board.people
        .filter((p) => p.active && p.cell === cell && (p.machineGroup ?? '') === group)
        .sort((a, b) => natural(a.name, b.name));
      const free: Free = (ok) => pool.filter((p) => !pl.used.has(p.id) && ok(p));
      const units = unitsOf(lanesOf(ix, groups.get(group)!), options.twoMachines);
      planLongPairs(pl, units, free);
      planShared(pl, units, free);
      planSingles(pl, units, free);
      surplus.push(...free(() => true).map((p) => ({ personId: p.id, cell, group })));
    }
  }
  const placements = board.positions.flatMap((p) =>
    pl.codes.flatMap((c) => cells.get(`${p.id}|${c}`) ?? []),
  );
  return { placements, surplus, options };
}
