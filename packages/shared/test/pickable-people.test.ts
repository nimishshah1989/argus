import { describe, expect, it } from 'vitest';
import { isPickable, repairPeople } from '../src/config.js';

// Bug sweep 22 Dec: "Demo Admin" was offered as a person to hand a breakdown to and to credit with a repair, and
// "Shop Floor Board" as someone to put on duty. A seat with only a board or admin sign-in is never offered.
const person = (
  id: string,
  team: string,
  extra: { active?: boolean; systemOnly?: boolean } = {},
) => ({
  id,
  team,
  active: extra.active ?? true,
  ...(extra.systemOnly === undefined ? {} : { systemOnly: extra.systemOnly }),
});

describe('people a picker may offer', () => {
  it('leaves out the admin and board seats and anyone switched off', () => {
    expect(isPickable(person('a', 'maintenance'))).toBe(true);
    expect(isPickable(person('b', 'maintenance', { systemOnly: false }))).toBe(true);
    expect(isPickable(person('c', 'maintenance', { systemOnly: true }))).toBe(false);
    expect(isPickable(person('d', 'maintenance', { active: false }))).toBe(false);
  });
  it('repair pickers keep the repair teams only, without the admin seat', () => {
    const list = [
      person('fitter', 'maintenance'),
      person('admin', 'maintenance', { systemOnly: true }),
      person('vendor', 'vendor'),
      person('operator', 'production'),
    ];
    expect(repairPeople(list).map((p) => p.id)).toEqual(['fitter', 'vendor']);
  });
});
