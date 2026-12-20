import { describe, expect, it } from 'vitest';
import {
  indexBoard,
  planMetrics,
  rotate,
  unplacedPeople,
  type Placement,
  type RosterBoard,
} from '../src/roster/index.js';
import { BOARD } from './roster-fixture.js';

/** Bhaven's review row 67: a fourth shift, General, that nobody rotates into or out of. */
const GENERAL = {
  code: 'G',
  name: 'General shift',
  startsAt: '09:00',
  endsAt: '17:30',
  rotates: false,
} as const;

const position = BOARD.positions.find((p) => p.active && p.category === 'operator')!;
const personId = unplacedPeople(BOARD)[0]!;
const inGeneral: Placement = {
  positionId: position.id,
  shiftCode: 'G',
  personId,
  hours: null,
};

const withGeneral: RosterBoard = {
  ...BOARD,
  shifts: [...BOARD.shifts, GENERAL],
  positions: BOARD.positions.map((p) =>
    p.id === position.id ? { ...p, required: { ...p.required, G: 1 } } : p,
  ),
  placements: [...BOARD.placements, inGeneral],
};

const options = { cells: [], direction: 1, includeStaff: false } as const;
const key = (p: Placement) => `${p.positionId}|${p.shiftCode}|${p.personId}`;

describe('the General shift', () => {
  it('keeps its people when the roster rotates', () => {
    const turned = rotate(withGeneral, options);
    expect(turned.placements.filter((p) => p.shiftCode === 'G')).toEqual([inGeneral]);
  });

  it('moves nobody into it, and turns everyone else exactly as before', () => {
    const before = rotate(BOARD, options);
    const after = rotate(withGeneral, options);
    expect(
      after.placements
        .filter((p) => p.shiftCode !== 'G')
        .map(key)
        .sort(),
    ).toEqual(before.placements.map(key).sort());
    expect(after.moved).toBe(before.moved);
    expect(after.fixed).toBe(before.fixed + 1);
  });

  it('stays put in a cell that is not being rotated', () => {
    const cells = [BOARD.positions.find((p) => p.cell !== position.cell)!.cell];
    const turned = rotate(withGeneral, { ...options, cells });
    expect(turned.placements.map(key)).toContain(key(inGeneral));
  });

  it('is not the night shift, and does not change the handover', () => {
    expect(indexBoard(withGeneral).handover).toBe(indexBoard(BOARD).handover);
    // An empty General shift that no post needs leaves every figure, the night shift's included, as it was.
    const empty = { ...BOARD, shifts: withGeneral.shifts };
    const { vacantPositions, ...rest } = planMetrics(empty);
    const { vacantPositions: before, ...was } = planMetrics(BOARD);
    expect(rest).toEqual(was);
    expect(vacantPositions).toEqual([...before, 0]);
  });

  it('treats a shift saved without the flag as rotating', () => {
    expect(indexBoard(BOARD).spans.every((s) => s.rotates)).toBe(true);
    expect(indexBoard(withGeneral).spans.at(-1)).toMatchObject({ code: 'G', rotates: false });
  });
});
