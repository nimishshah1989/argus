import { describe, expect, it } from 'vitest';
import {
  applyChanges,
  fingerprint,
  freeIn,
  rotate,
  shiftsOfPeople,
  smartPlan,
  unplacedPeople,
  whoIsOn,
  type ChangeResult,
  type RosterBoard,
  type RosterChange,
} from '../src/roster/index.js';
import { BOARD, linesOf } from './roster-fixture.js';

const ok = (r: ChangeResult) => {
  if (!r.ok) throw new Error(`refused: ${JSON.stringify(r.refusals)}`);
  return r;
};
const refused = (r: ChangeResult) => (r.ok ? [] : r.refusals.map((x) => x.problem));
const position = (id: string) => BOARD.positions.find((p) => p.id === id)!;
const person = (id: string) => BOARD.people.find((p) => p.id === id)!;

const idle = unplacedPeople(BOARD)
  .map(person)
  .find((p) => p.twoMachines === 'no')!;
const taken = BOARD.placements.find((p) => position(p.positionId).category === 'operator')!;
const elsewhere = BOARD.positions.find(
  (p) =>
    p.category === 'operator' &&
    p.id !== taken.positionId &&
    p.cell === position(taken.positionId).cell,
)!;

describe('changing the board', () => {
  it('places, stretches and removes a person', () => {
    const where = { positionId: elsewhere.id, shiftCode: '3', personId: idle.id };
    const r = ok(
      applyChanges(BOARD, [
        { op: 'place', ...where },
        { op: 'hours', ...where, hours: 12 },
      ]),
    );
    expect(r.placements.at(-1)).toEqual({ ...where, hours: 12 });
    const after = { ...BOARD, placements: r.placements };
    expect(ok(applyChanges(after, [{ op: 'remove', ...where }])).placements).toEqual(
      BOARD.placements,
    );
  });

  it('refuses a second position in the same shift for a person who runs one machine', () => {
    const one = BOARD.people.find((p) => p.id === taken.personId)!;
    const board: RosterBoard = {
      ...BOARD,
      people: BOARD.people.map((p) => (p.id === one.id ? { ...p, twoMachines: 'no' } : p)),
    };
    const r = applyChanges(board, [
      { op: 'place', positionId: elsewhere.id, shiftCode: taken.shiftCode, personId: one.id },
    ]);
    expect(refused(r)).toEqual(['double_booked']);
  });

  it('allows two machines in one cell to a person who agreed, on a standard shift only', () => {
    const board: RosterBoard = {
      ...BOARD,
      people: BOARD.people.map((p) =>
        p.id === taken.personId ? { ...p, twoMachines: 'short' } : p,
      ),
    };
    const second = {
      positionId: elsewhere.id,
      shiftCode: taken.shiftCode,
      personId: taken.personId,
    };
    expect(applyChanges(board, [{ op: 'place', ...second }]).ok).toBe(true);
    expect(refused(applyChanges(board, [{ op: 'place', ...second, hours: 12 }]))).toEqual([
      'double_booked',
    ]);
    const far = BOARD.positions.find(
      (p) => p.cell !== position(taken.positionId).cell && p.category === 'operator',
    )!;
    expect(refused(applyChanges(board, [{ op: 'place', ...second, positionId: far.id }]))).toEqual([
      'double_booked',
    ]);
  });

  it('refuses what is not on the board, and applies nothing when one change is refused', () => {
    const where = { positionId: elsewhere.id, shiftCode: '3', personId: idle.id };
    expect(
      refused(
        applyChanges(BOARD, [
          { op: 'place', ...where },
          { op: 'remove', ...where, shiftCode: '1' },
        ]),
      ),
    ).toEqual(['not_there']);
    const before = structuredClone(BOARD);
    const half = applyChanges(BOARD, [
      { op: 'place', ...where },
      { op: 'remove', ...where, shiftCode: '1' },
    ]);
    expect(half).not.toHaveProperty('placements');
    expect(BOARD).toEqual(before);
    expect(refused(applyChanges(BOARD, [{ op: 'place', ...taken }]))).toEqual(['already_there']);
    expect(refused(applyChanges(BOARD, [{ op: 'place', ...where, shiftCode: '9' }]))).toEqual([
      'unknown_shift',
    ]);
    expect(refused(applyChanges(BOARD, [{ op: 'place', ...where, personId: 'nobody' }]))).toEqual([
      'unknown_person',
    ]);
    const off: RosterBoard = {
      ...BOARD,
      positions: BOARD.positions.map((p) => (p.id === elsewhere.id ? { ...p, active: false } : p)),
    };
    expect(refused(applyChanges(off, [{ op: 'place', ...where }]))).toEqual(['position_off']);
    const left: RosterBoard = {
      ...BOARD,
      people: BOARD.people.map((p) => (p.id === idle.id ? { ...p, active: false } : p)),
    };
    expect(refused(applyChanges(left, [{ op: 'place', ...where }]))).toEqual(['person_left']);
  });
});

describe('replacing the board', () => {
  it('refuses a plan that places somebody who has left', () => {
    const gone = BOARD.placements[0]!.personId;
    const left: RosterBoard = {
      ...BOARD,
      people: BOARD.people.map((p) => (p.id === gone ? { ...p, active: false } : p)),
    };
    const r = applyChanges(left, [{ op: 'replace', placements: BOARD.placements }]);
    expect(refused(r)).toContain('person_left');
  });

  it('refuses a plan that names the same placement twice', () => {
    const plan = [...BOARD.placements, BOARD.placements[0]!];
    expect(refused(applyChanges(BOARD, [{ op: 'replace', placements: plan }]))).toEqual([
      'already_there',
    ]);
  });
});

describe('undo', () => {
  const steps: RosterChange[][] = [
    [{ op: 'place', positionId: elsewhere.id, shiftCode: '3', personId: idle.id, hours: 10 }],
    [{ op: 'remove', ...taken }],
    [
      {
        op: 'replace',
        placements: smartPlan(BOARD, { longPairs: true, twoMachines: true }).placements,
      },
    ],
    [
      {
        op: 'replace',
        placements: rotate(BOARD, {
          cells: ['2'],
          direction: 1,
          includeStaff: false,
        }).placements.filter((p) => position(p.positionId).cell === '2'),
        cells: ['2'],
      },
    ],
  ];

  it.each(
    steps.map((s) => [s[0]!.op + ('cells' in s[0]! && s[0].cells ? ' one cell' : ''), s] as const),
  )('puts the board back after %s', (_name, changes) => {
    const done = ok(applyChanges(BOARD, changes));
    expect(fingerprint(done.placements)).not.toBe(fingerprint(BOARD.placements));
    const back = ok(
      applyChanges(
        { ...BOARD, placements: done.placements },
        done.undo,
        fingerprint(done.placements),
      ),
    );
    expect(fingerprint(back.placements)).toBe(fingerprint(BOARD.placements));
  });

  it('undoes several steps, newest first', () => {
    let board = BOARD;
    const stack: RosterChange[][] = [];
    for (const changes of steps.slice(0, 3)) {
      const done = ok(applyChanges(board, changes));
      stack.push(done.undo);
      board = { ...board, placements: done.placements };
    }
    while (stack.length)
      board = { ...board, placements: ok(applyChanges(board, stack.pop()!)).placements };
    expect([...linesOf(board.placements)].sort()).toEqual([...linesOf(BOARD.placements)].sort());
  });

  it('does not undo over somebody else’s later change', () => {
    const done = ok(applyChanges(BOARD, steps[2]!));
    const mine = fingerprint(done.placements);
    const theirs = ok(
      applyChanges({ ...BOARD, placements: done.placements }, [
        { op: 'remove', ...done.placements[0]! },
      ]),
    );
    expect(
      refused(applyChanges({ ...BOARD, placements: theirs.placements }, done.undo, mine)),
    ).toEqual(['board_changed']);
  });
});

describe('who is where', () => {
  it('names who stands on a machine, per shift', () => {
    const machineId = position(taken.positionId).machineId!;
    expect(whoIsOn(BOARD, machineId, taken.shiftCode)).toContainEqual(taken);
    expect(whoIsOn(BOARD, machineId).length).toBeGreaterThanOrEqual(
      whoIsOn(BOARD, machineId, taken.shiftCode).length,
    );
    expect(whoIsOn(BOARD, 'no-such-machine')).toEqual([]);
  });

  it('lists who is free in a shift', () => {
    const free = freeIn(BOARD, taken.shiftCode);
    expect(free).toContain(idle.id);
    expect(free).not.toContain(taken.personId);
    expect(shiftsOfPeople(BOARD).get(taken.personId)).toContain(taken.shiftCode);
    expect(shiftsOfPeople(BOARD).has(idle.id)).toBe(false);
  });
});
