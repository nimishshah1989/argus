import { indexBoard } from './board.js';
import type { Placement, RosterBoard } from './types.js';

/** Who stands on the machine, in every shift or in one. */
export function whoIsOn(board: RosterBoard, machineId: string, shiftCode?: string): Placement[] {
  const ix = indexBoard(board);
  return board.placements.filter((p) => {
    const position = ix.position.get(p.positionId);
    return (
      position?.active === true &&
      position.machineId === machineId &&
      (shiftCode === undefined || p.shiftCode === shiftCode) &&
      ix.person.get(p.personId)?.active === true
    );
  });
}

/** Working people who stand nowhere in that shift. */
export function freeIn(board: RosterBoard, shiftCode: string): string[] {
  const ix = indexBoard(board);
  return board.people
    .filter((p) => p.active && ix.shiftUse(p.id, shiftCode) === 0)
    .map((p) => p.id);
}

/** The shifts each placed person works, in shift order. */
export function shiftsOfPeople(board: RosterBoard): Map<string, string[]> {
  const ix = indexBoard(board);
  const out = new Map<string, string[]>();
  for (const p of board.people) {
    if (!p.active) continue;
    const codes = ix.spans.map((s) => s.code).filter((c) => ix.shiftUse(p.id, c) > 0);
    if (codes.length) out.set(p.id, codes);
  }
  return out;
}
