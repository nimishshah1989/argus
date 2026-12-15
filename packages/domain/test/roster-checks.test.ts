import { describe, expect, it } from 'vitest';
import {
  cellLeaders,
  comparePlans,
  gapRows,
  overtimeOf,
  rosterChecks,
  rotate,
  unplacedPeople,
  type CheckType,
  type OvertimeRules,
  type Placement,
  type RosterBoard,
  type RosterPerson,
} from '../src/roster/index.js';
import { BOARD, EXPECTED, linesOf } from './roster-fixture.js';

const count = (board: RosterBoard, type: CheckType, rules?: OvertimeRules): number =>
  rosterChecks(board, rules).filter((c) => c.type === type).length;

/** A maintenance fitter on the board's first support post, for the checks his production data has no case of. */
function withFitter(
  person: Partial<RosterPerson>,
  hours: number | null,
  shifts = ['1'],
): RosterBoard {
  const fitter: RosterPerson = {
    id: 'fitter',
    name: 'Fitter One',
    employeeCode: 'M-1',
    employmentType: 'permanent',
    cell: '1',
    machineGroup: null,
    maxShiftHours: 12,
    twoMachines: 'no',
    worksSunday: null,
    fixedShift: null,
    rosterRole: 'Fitter',
    active: true,
    team: 'maintenance',
    ...person,
  };
  const post = {
    ...BOARD.positions.find((p) => p.category === 'support')!,
    id: 'crew',
    team: 'maintenance' as const,
    label: 'Maintenance crew',
  };
  return {
    ...BOARD,
    people: [...BOARD.people, fitter],
    positions: [...BOARD.positions, post],
    placements: [
      ...BOARD.placements,
      ...shifts.map((shiftCode) => ({ positionId: 'crew', shiftCode, personId: 'fitter', hours })),
    ],
  };
}

describe('checks on his board', () => {
  it.each([
    ['other_machine_group', 'Different machine group'],
    ['nobody_placed', 'Nobody assigned'],
    ['position_not_linked', 'Machine not in master'],
    ['over_plan', 'Over plan'],
    ['machine_listed_twice', 'Machine listed twice'],
    ['machine_without_position', 'Machine has no manpower row'],
  ] as const)('%s matches his count of "%s"', (type, his) => {
    expect(count(BOARD, type)).toBe(EXPECTED.checks[his]);
  });

  it('finds none of the errors his Checks tab finds none of', () => {
    for (const type of [
      'double_booked',
      'duplicate_employee_code',
      'left_but_placed',
      'hours_beyond_agreed',
    ] as const)
      expect(count(BOARD, type)).toBe(0);
  });

  it('lists errors first', () => {
    const board = withFitter({ active: false }, null);
    expect(rosterChecks(board)[0]).toMatchObject({
      severity: 'error',
      type: 'left_but_placed',
      personId: 'fitter',
    });
  });

  it('warns when a person is planned longer than they agreed to', () => {
    const board = withFitter({ maxShiftHours: 10 }, 12);
    expect(rosterChecks(board).find((c) => c.type === 'hours_beyond_agreed')).toMatchObject({
      personId: 'fitter',
      value: 12,
      limit: 10,
    });
    expect(count(withFitter({ maxShiftHours: 12 }, 12), 'hours_beyond_agreed')).toBe(0);
  });

  it('warns about a person standing in two shifts', () => {
    expect(
      rosterChecks(withFitter({}, null, ['1', '2'])).some(
        (c) => c.type === 'more_than_one_shift' && c.personId === 'fitter',
      ),
    ).toBe(true);
  });
});

describe('maintenance overtime', () => {
  const rules: OvertimeRules = { daysPerWeek: 6, weeklyLimit: { maintenance: 12 } };

  it('counts planned hours past the standard shift, per day and per week', () => {
    const row = overtimeOf(withFitter({}, 12), rules).find((r) => r.personId === 'fitter');
    expect(row).toMatchObject({
      hoursPerDay: 12,
      overtimePerDay: 4,
      overtimePerWeek: 24,
      weeklyLimit: 12,
      overLimit: true,
    });
  });

  it('warns when a maintenance person is planned over the weekly limit', () => {
    expect(
      rosterChecks(withFitter({}, 12), rules).find((c) => c.type === 'overtime_over_limit'),
    ).toMatchObject({
      severity: 'warning',
      personId: 'fitter',
      value: 24,
      limit: 12,
    });
  });

  it('stays quiet at the limit, and for a team with no limit', () => {
    expect(count(withFitter({}, 10), 'overtime_over_limit', rules)).toBe(0);
    expect(count(withFitter({ team: 'production' }, 12), 'overtime_over_limit', rules)).toBe(0);
  });

  it('counts two shifts in a day as overtime', () => {
    const row = overtimeOf(withFitter({}, null, ['1', '2']), rules).find(
      (r) => r.personId === 'fitter',
    );
    expect(row).toMatchObject({ hoursPerDay: 16, overtimePerDay: 8 });
  });
});

describe('rotation', () => {
  it('previews his numbers, forward and backward with staff', () => {
    const f = rotate(BOARD, { cells: [], direction: 1, includeStaff: false });
    expect({
      moved: f.moved,
      fixed: f.fixed,
      staff: f.staff,
      nr: f.notRequired,
      slots: f.positions,
    }).toEqual(EXPECTED.rotation.forward);
    const b = rotate(BOARD, { cells: [], direction: -1, includeStaff: true });
    expect({
      moved: b.moved,
      fixed: b.fixed,
      staff: b.staff,
      nr: b.notRequired,
      slots: b.positions,
    }).toEqual(EXPECTED.rotation.backwardWithStaff);
  });

  it('moves everyone to the same places as his rotation', () => {
    expect(
      linesOf(rotate(BOARD, { cells: [], direction: 1, includeStaff: false }).placements),
    ).toEqual(EXPECTED.rotationForwardPlacements);
  });

  it('keeps a fixed-shift person and the other cells where they are', () => {
    const first = BOARD.placements.find(
      (p) => BOARD.positions.find((x) => x.id === p.positionId)!.cell === '2',
    )!;
    const board = {
      ...BOARD,
      people: BOARD.people.map((p) =>
        p.id === first.personId ? { ...p, fixedShift: first.shiftCode } : p,
      ),
    };
    const r = rotate(board, { cells: ['2'], direction: 1, includeStaff: false });
    expect(r.fixed).toBeGreaterThan(0);
    expect(r.moved).toBeGreaterThan(0);
    const inCell = (list: readonly Placement[]) =>
      list.filter((p) => BOARD.positions.find((x) => x.id === p.positionId)!.cell === '2');
    const whole = rotate(BOARD, { cells: [], direction: 1, includeStaff: false }).placements;
    const others = (list: readonly Placement[]) =>
      linesOf(inCell(list).filter((p) => p.personId !== first.personId)).sort();
    expect(others(r.placements)).toEqual(others(whole));
    expect(r.placements).toContainEqual(first);
    const elsewhere = (list: readonly Placement[]) =>
      linesOf(list.filter((p) => BOARD.positions.find((x) => x.id === p.positionId)!.cell !== '2'));
    expect(elsewhere(r.placements)).toEqual(elsewhere(BOARD.placements));
  });
});

describe('gaps, leaders and comparing plans', () => {
  it('gives his Gaps table', () => {
    const rows = gapRows(BOARD).map((r) => ({
      a: r.cell,
      pos: r.positions,
      ...Object.fromEntries(
        r.shifts.flatMap((s) => [
          [`n${s.shiftCode}`, s.need],
          [`p${s.shiftCode}`, s.placed],
          [`v${s.shiftCode}`, s.vacant],
        ]),
      ),
      vt: r.vacant,
    }));
    expect(rows).toEqual(EXPECTED.gaps);
  });

  it('lists the people his board leaves unplaced', () => {
    expect(unplacedPeople(BOARD)).toEqual(EXPECTED.unplaced);
    expect(EXPECTED.unplaced.length).toBeGreaterThan(0);
  });

  it('names a cell’s leaders by role, highest first', () => {
    const leaders = cellLeaders(BOARD, '2');
    expect(leaders.map((l) => l.role)).toEqual(BOARD.staffRoles);
    expect(leaders.flatMap((l) => l.personIds).length).toBeGreaterThan(0);
  });

  it('compares the current roster with a saved plan', () => {
    const saved = BOARD.placements;
    const [gone, longer, ...rest] = saved;
    const now = [
      { ...longer!, hours: 12 },
      ...rest,
      { ...gone!, shiftCode: gone!.shiftCode === '1' ? '2' : '1' },
    ];
    const d = comparePlans(now, saved);
    expect(d.added).toHaveLength(1);
    expect(d.removed).toEqual([gone]);
    expect(d.hoursChanged).toEqual([{ from: longer, to: { ...longer!, hours: 12 } }]);
    expect(comparePlans(saved, saved)).toEqual({ added: [], removed: [], hoursChanged: [] });
  });
});
