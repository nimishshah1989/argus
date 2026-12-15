import { describe, expect, it } from 'vitest';
import { ROSTER_RULES_DEFAULT, type PlannerPerson, type PlannerPosition } from '@uptimo/shared';
import {
  boardModel,
  candidates,
  checkGroups,
  overtimeRows,
  NO_FILTER,
  type Reply,
} from './model.js';

/** A small invented plant: one machine position and one maintenance crew, three shifts, four people. */
const person = (id: string, name: string, extra: Partial<PlannerPerson> = {}): PlannerPerson => ({
  id,
  name,
  title: null,
  employeeCode: id,
  employmentType: 'permanent',
  cell: 'Cell 1',
  machineGroup: 'VMC',
  maxShiftHours: 12,
  twoMachines: 'no',
  worksSunday: null,
  fixedShift: null,
  rosterRole: null,
  active: true,
  team: 'production',
  ...extra,
});
const position = (id: string, extra: Partial<PlannerPosition> = {}): PlannerPosition => ({
  id,
  cell: 'Cell 1',
  section: null,
  label: id,
  category: 'operator',
  team: 'production',
  machineId: null,
  machineGroup: 'VMC',
  required: { '1': 1, '2': 1 },
  active: true,
  sort: 0,
  ...extra,
});

const reply = (placements: Reply['placements']): Reply => ({
  shifts: [
    { code: '1', name: '1st shift', startsAt: '07:00', endsAt: '15:30' },
    { code: '2', name: '2nd shift', startsAt: '15:00', endsAt: '23:30' },
  ],
  rules: { ...ROSTER_RULES_DEFAULT, weeklyOvertimeLimit: { production: null, maintenance: 12 } },
  machines: [],
  positions: [
    position('vmc-1'),
    position('crew', { cell: 'Maintenance', team: 'maintenance', category: 'support' }),
  ],
  people: [
    person('a', 'Asha Example'),
    person('b', 'Bala Example', { employmentType: 'contract' }),
    person('c', 'Cell Two Example', { cell: 'Cell 2', machineGroup: 'HMC' }),
    person('f', 'Farid Example', { team: 'maintenance', cell: 'Maintenance' }),
  ],
  placements,
  fingerprint: 'x',
  approval: null,
  lockedPlan: null,
  may: { edit: true, approve: true, settings: true },
});

const at = (
  positionId: string,
  personId: string,
  shiftCode = '1',
  hours: number | null = null,
) => ({
  positionId,
  personId,
  shiftCode,
  hours,
});

describe('the board', () => {
  it('counts each shift, the people placed and the machine hours of operator posts only', () => {
    const model = boardModel(reply([at('vmc-1', 'a'), at('crew', 'f')]));
    expect(model.tiles.map((t) => [t.name, t.placed, t.need, t.vacant])).toEqual([
      ['1st shift', 2, 2, 0],
      ['2nd shift', 0, 2, 2],
    ]);
    expect(model.hours).toMatchObject({ need: 16, planned: 8, percent: 50 });
    expect(model.people).toEqual({ placed: 2, contract: 0, apprentice: 0, permanent: 2 });
    expect(model.groups.map((g) => g.cell)).toEqual(['Cell 1', 'Maintenance']);
  });

  it('shows the maintenance crew alone with the Team filter, and vacancies with the quick filter', () => {
    const board = reply([at('vmc-1', 'a'), at('vmc-1', 'b', '2'), at('crew', 'f')]);
    const crew = boardModel(board, { ...NO_FILTER, team: 'maintenance' });
    expect(crew.groups.flatMap((g) => g.rows.map((r) => r.position.id))).toEqual(['crew']);
    expect(crew.tiles[0]).toMatchObject({ placed: 1, need: 1 });
    const vacant = boardModel(board, { ...NO_FILTER, quick: 'vacancy' });
    expect(vacant.groups.flatMap((g) => g.rows.map((r) => r.position.id))).toEqual(['crew']);
    const contract = boardModel(board, { ...NO_FILTER, quick: 'contract' });
    expect(contract.groups.flatMap((g) => g.rows.map((r) => r.position.id))).toEqual(['vmc-1']);
  });
});

describe('who can be placed', () => {
  it('offers people of the position’s team who are free in that shift, their own cell and group first', () => {
    const board = reply([at('vmc-1', 'a')]);
    expect(candidates(board, 'vmc-1', '1').map((p) => p.id)).toEqual(['b', 'c']);
    expect(candidates(board, 'vmc-1', '2').map((p) => p.id)).toEqual(['a', 'b', 'c']);
    expect(candidates(board, 'crew', '1').map((p) => p.id)).toEqual(['f']);
  });

  it('never offers a person who has left', () => {
    const board = reply([]);
    board.people[1] = { ...board.people[1]!, active: false };
    expect(candidates(board, 'vmc-1', '1').map((p) => p.id)).toEqual(['a', 'c']);
  });
});

describe('overtime and checks', () => {
  it('lists planned overtime with the limit of the team, and warns only past a limit that is set', () => {
    const board = reply([at('vmc-1', 'a', '1', 12), at('crew', 'f', '1', 12)]);
    expect(
      overtimeRows(board).map((r) => [r.name, r.overtimePerWeek, r.weeklyLimit, r.overLimit]),
    ).toEqual([
      ['Asha Example', 24, null, false],
      ['Farid Example', 24, 12, true],
    ]);
    const over = checkGroups(board).find((g) => g.type === 'overtime_over_limit');
    expect(over?.items.map((c) => c.personId)).toEqual(['f']);
  });

  it('puts errors before warnings before notes', () => {
    const board = reply([at('vmc-1', 'a'), at('crew', 'a')]);
    const order = checkGroups(board).map((g) => g.severity);
    expect(order).toEqual([...order].sort((x, y) => RANK[x] - RANK[y]));
    expect(checkGroups(board)[0]?.type).toBe('double_booked');
  });
});
const RANK = { error: 0, warning: 1, info: 2 } as const;
