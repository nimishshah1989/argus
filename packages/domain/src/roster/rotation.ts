import { cellsOf, indexBoard, rotatingSpans, shiftCounts } from './board.js';
import { isStaff, placementKey, type Placement, type RosterBoard } from './types.js';

export interface RotationOptions {
  /** Cells to rotate; empty is every cell. */
  cells: readonly string[];
  direction: 1 | -1;
  /** Rotate staff posts too (engineers, executives, the head). */
  includeStaff: boolean;
}

export interface Rotation {
  placements: Placement[];
  positions: number;
  moved: number;
  /** Staying put: fixed-shift people, people in a shift outside the rotation, staff, and people whose next shift is not required at their position. */
  fixed: number;
  staff: number;
  notRequired: number;
}

/**
 * Everyone moves to their next shift on the same position, so the whole roster turns over together. A moved person
 * starts the new shift at standard hours. Nothing is changed: the caller applies `placements`.
 */
export function rotate(board: RosterBoard, options: RotationOptions): Rotation {
  const ix = indexBoard(board);
  // A shift outside the rotation (the General shift) keeps its people, and nobody turns into it.
  const codes = rotatingSpans(ix.spans).map((s) => s.code);
  const kept = ix.spans.filter((s) => !s.rotates).map((s) => s.code);
  const out: Rotation = {
    placements: [],
    positions: 0,
    moved: 0,
    fixed: 0,
    staff: 0,
    notRequired: 0,
  };
  for (const p of board.positions) {
    const turn = p.active && (!options.cells.length || options.cells.includes(p.cell));
    if (!turn) {
      for (const c of [...codes, ...kept]) out.placements.push(...ix.at(p.id, c));
      continue;
    }
    for (const c of kept) {
      const staying = ix.at(p.id, c);
      out.fixed += staying.length;
      out.placements.push(...staying);
    }
    out.positions++;
    const next = new Map<string, Placement[]>(codes.map((c) => [c, []]));
    codes.forEach((code, i) => {
      for (const x of ix.at(p.id, code)) {
        const dest = codes[(i + options.direction + codes.length) % codes.length]!;
        const person = ix.person.get(x.personId);
        let stay = true;
        if (person?.fixedShift) out.fixed++;
        else if (p.category === 'staff' && !options.includeStaff) out.staff++;
        else if (!(p.required[dest] ?? 0)) out.notRequired++;
        else stay = false;
        if (stay) next.get(code)!.push(x);
        else {
          next.get(dest)!.push({ ...x, shiftCode: dest, hours: null });
          out.moved++;
        }
      }
    });
    for (const c of codes) out.placements.push(...next.get(c)!);
  }
  return out;
}

export interface PlanDifference {
  /** Placements `a` has and `b` does not, and the other way round. */
  added: Placement[];
  removed: Placement[];
  /** Same person, position and shift, other hours. */
  hoursChanged: { from: Placement; to: Placement }[];
}

/** `a` compared to `b` ("current roster vs a saved plan"). */
export function comparePlans(a: readonly Placement[], b: readonly Placement[]): PlanDifference {
  const inA = new Map(a.map((p) => [placementKey(p), p]));
  const inB = new Map(b.map((p) => [placementKey(p), p]));
  return {
    added: a.filter((p) => !inB.has(placementKey(p))),
    removed: b.filter((p) => !inA.has(placementKey(p))),
    hoursChanged: a.flatMap((to) => {
      const from = inB.get(placementKey(to));
      return from && (from.hours ?? null) !== (to.hours ?? null) ? [{ from, to }] : [];
    }),
  };
}

export interface GapRow {
  cell: string;
  positions: number;
  shifts: { shiftCode: string; need: number; placed: number; vacant: number }[];
  vacant: number;
}

/** Need, placed and vacant per cell and shift: the Gaps table. */
export function gapRows(board: RosterBoard): GapRow[] {
  const ix = indexBoard(board);
  return cellsOf(board).map((cell) => {
    const list = board.positions.filter((p) => p.cell === cell);
    const shifts = shiftCounts(ix, list).map(({ shiftCode, need, placed, vacant }) => ({
      shiftCode,
      need,
      placed,
      vacant,
    }));
    return {
      cell,
      positions: list.filter((p) => p.active).length,
      shifts,
      vacant: shifts.reduce((n, s) => n + s.vacant, 0),
    };
  });
}

/** Working people who stand on no active position. */
export function unplacedPeople(board: RosterBoard): string[] {
  const ix = indexBoard(board);
  return board.people
    .filter((p) => p.active && !ix.of(p.id).some((x) => ix.position.get(x.positionId)!.active))
    .map((p) => p.id);
}

/** People who lead a cell: staff roles, by home cell, in the order of `staffRoles`. */
export function cellLeaders(
  board: RosterBoard,
  cell: string,
): { role: string; personIds: string[] }[] {
  return board.staffRoles.map((role) => ({
    role,
    personIds: board.people
      .filter((p) => p.active && p.cell === cell && p.rosterRole === role && isStaff(board, p))
      .map((p) => p.id),
  }));
}
