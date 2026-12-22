import { describe, expect, it } from 'vitest';
import { matchPeople } from './team-shifts.js';

/** The usual-shift load (Bhaven's review row 66): the old team list's short names find the plant's full names. */
describe('matching a workbook name to the plant’s people', () => {
  const person = (name: string, shortName: string | null = null, active = true) => ({
    name,
    shortName,
    active,
  });
  const people = [
    person('Arjun Kumar Mehta'),
    person('DESAI KIRAN RAMESH'),
    person('Kiran Patel', 'Kiran P'),
    person('Neel Shah'),
    person('Neel Sharma'),
    person('Om Joshi', null, false),
    person('Om Jain'),
  ];
  const names = (name: string) => matchPeople(people, name).map((p) => p.name);

  it('takes an exact full or short name first', () => {
    expect(names('kiran p')).toEqual(['Kiran Patel']);
    expect(names('Neel Shah')).toEqual(['Neel Shah']);
  });

  it('finds "first name + initial" in a full name written in any order', () => {
    expect(names('Arjun M')).toEqual(['Arjun Kumar Mehta']);
    expect(names('Arjun M.')).toEqual(['Arjun Kumar Mehta']);
    expect(names('Kiran D')).toEqual(['DESAI KIRAN RAMESH']);
  });

  it('leaves a name that fits two people ambiguous, unless only one is still active', () => {
    expect(names('Neel S')).toEqual(['Neel Shah', 'Neel Sharma']);
    expect(names('Om J')).toEqual(['Om Jain']);
  });

  it('finds nobody for a lone first name or a name nobody holds', () => {
    expect(names('Arjun')).toEqual([]);
    expect(names('Ravi K')).toEqual([]);
  });
});
