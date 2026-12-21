import { describe, expect, it } from 'vitest';
import { legacyCode } from './legacy-people.js';
import { displayName, matchName, planPeople, type HrRow, type PlantPerson } from './people-hr.js';

/** Invented names only. */
const row = (
  empId: string,
  name: string,
  department = 'Maintenance',
  designation = 'Technician',
): HrRow => ({
  empId,
  name,
  department,
  designation,
});
let n = 0;
const person = (name: string, over: Partial<PlantPerson> = {}): PlantPerson => ({
  id: `p${++n}`,
  name,
  team: 'production',
  pending: true,
  active: true,
  login: null,
  ...over,
});
const staff = (name: string, role = 'technician'): PlantPerson =>
  person(name, {
    team: 'maintenance',
    pending: false,
    login: { id: `l${n}`, username: 'x', role },
  });

describe('matchName', () => {
  const hr = row('7', 'Quentin Varkey');
  it.each([
    ['Quentin V', 'sure'],
    ['Quentin', 'sure'],
    ['quentin varkey', 'sure'],
    ['Varkey Quentin', 'sure'],
    ['Quen Varkey', 'sure'],
    ['Quentin Q', 'confirm'],
    ['Quen V', 'confirm'],
    ['Quentim', 'confirm'],
    ['Quintin V', 'confirm'],
    ['Lalit V', null],
    ['Quentin Varkey Jr', null],
  ])('%s -> %s', (held, want) => expect(matchName(held, hr)).toBe(want));
});

describe('planPeople', () => {
  it('keeps whoever signs in, folds the rest in, and only maintenance rows get a login', () => {
    const keep = staff('Quentin V');
    const dup = person('Quentin');
    const code = person(legacyCode('Quentin Varkey'));
    const other = person(legacyCode('Ishaan'));
    const plan = planPeople(
      [row('7', 'QUENTIN VARKEY'), row('8', 'Ishaan Moredia', 'Production')],
      [keep, dup, code, other],
    );
    expect(plan.staff).toHaveLength(1);
    expect(plan.staff[0]).toMatchObject({
      username: 'cepl7',
      waiting: false,
      keeper: { person: keep },
    });
    expect(plan.staff[0]?.duplicates.map((d) => d.person)).toEqual([dup, code]);
    expect(plan.namedCodes).toEqual([
      { person: other, hr: row('8', 'Ishaan Moredia', 'Production') },
    ]);
  });

  it('waits for an answer on a similar name, and a rejected one is left alone', () => {
    const people = [staff('Quentin Q')];
    expect(planPeople([row('7', 'Quentin Varkey')], people).staff[0]?.waiting).toBe(true);
    const accepted = planPeople([row('7', 'Quentin Varkey')], people, {
      accept: ['7'],
      reject: [],
    });
    expect(accepted.staff[0]?.waiting).toBe(false);
    const rejected = planPeople([row('7', 'Quentin Varkey')], people, {
      accept: [],
      reject: ['7'],
    });
    expect(rejected.staff[0]).toMatchObject({ keeper: null, waiting: false });
  });

  it('a person the plant names for an employee is folded in, whatever the name', () => {
    const other = staff('Lalit Q');
    const plan = planPeople([row('7', 'Quentin Varkey')], [other], {
      accept: [],
      reject: [],
      link: { '7': ['lalit q'] },
    });
    expect(plan.staff[0]).toMatchObject({
      waiting: false,
      keeper: { person: other, why: 'named by the plant' },
    });
  });

  it('a person two rows claim makes both wait', () => {
    const plan = planPeople([row('1', 'Mira Sen'), row('2', 'Mira Sood')], [person('Mira')]);
    expect(plan.staff.map((s) => s.waiting)).toEqual([true, true]);
  });

  it('lists unlisted maintenance logins but never an admin, and finds the cell phones', () => {
    const gone = staff('Bala R');
    const admin = staff('Head Person', 'admin');
    const phone = person('cell4', {
      pending: false,
      login: { id: 'c4', username: 'cell4', role: 'operator' },
    });
    const plan = planPeople([], [gone, admin, phone]);
    expect(plan.unlisted).toEqual([gone]);
    expect(plan.cellPhones).toEqual([{ person: phone, cellNumber: 4 }]);
  });
});

describe('displayName', () => {
  it('title-cases a roll written in one case and keeps mixed case', () => {
    expect(displayName('  QUENTIN   VARKEY ')).toBe('Quentin Varkey');
    expect(displayName('quentin mcVarkey')).toBe('quentin mcVarkey');
  });
});
