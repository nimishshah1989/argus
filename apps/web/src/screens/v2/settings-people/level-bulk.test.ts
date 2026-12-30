import { describe, expect, it, vi } from 'vitest';
import type { QueryClient } from '@tanstack/react-query';
import type { TFunction } from 'i18next';
import { DEFAULT_GRANTS } from '@uptimo/domain';
import type { AccessRole } from '@uptimo/shared/access';
import type { LoginAdmin, PersonAdmin } from '@uptimo/shared/people';
import type { CrudCtx } from '../../../patterns/crud-spec.js';
import { levelKey, withLevels } from './level-bulk.js';
import { peopleSpec } from './people-specs.js';

const t = ((key: string, o?: Record<string, unknown>) =>
  o ? `${key}:${JSON.stringify(o)}` : key) as unknown as TFunction;
const ctx = { t, lookups: {} } as unknown as CrudCtx;
const roles = Object.entries(DEFAULT_GRANTS).map(([key, caps]): AccessRole => ({
  key,
  id: null,
  name: null,
  base: key as AccessRole['base'],
  system: true,
  changed: false,
  capabilities: [...caps],
  logins: 0,
}));
const person = (id: string, name: string) => ({ id, name, active: true }) as PersonAdmin;
const login = (personId: string, role: string) =>
  ({
    id: `l-${personId}`,
    username: personId,
    role,
    accessRoleId: null,
    shared: false,
    personId,
    active: true,
  }) as LoginAdmin;
const access = { roles, logins: [login('a', 'technician'), login('b', 'operator')] };
const client = { invalidateQueries: vi.fn() } as unknown as QueryClient;

describe('level filter and Set level', () => {
  const spec = withLevels(peopleSpec, access, client, t);

  it('reads each person as a level, or no login', () => {
    expect(levelKey(person('a', 'A'), access)).toBe('technician');
    expect(levelKey(person('c', 'C'), access)).toBe('none');
  });

  it('adds a level dropdown after the team one, reading each person as a level or no login', () => {
    const selects = spec.selects!(ctx);
    expect(selects.map((s) => s.key)).toEqual(['team', 'level']);
    const level = selects[1]!;
    expect(level.allKey).toBe('people.levelAll');
    expect(level.value(person('a', 'A'), ctx)).toBe('people.role.technician');
    expect(level.value(person('c', 'C'), ctx)).toBe('people.login.none');
  });

  // 29 Dec, second pass: who can sign in, who has no login and who is switched off, as chips with counts.
  it('adds chips for can sign in, no login and switched off', () => {
    const chips = spec.chips!(ctx);
    expect(chips.map((chip) => chip.code)).toEqual(['login', 'none', 'off']);
    const rows = [person('a', 'A'), person('c', 'C'), { ...person('b', 'B'), active: false }];
    expect(chips.map((chip) => rows.filter(chip.test).map((row) => row.id))).toEqual([
      ['a'],
      ['c'],
      ['b'],
    ]);
  });

  it('orders people by team, then heads first and no login last, switched-off people at the end', () => {
    const team = spec.columns![0]!;
    const rows = [
      { ...person('c', 'Chirag'), team: 'maintenance' },
      { ...person('b', 'Bina'), team: 'production' },
      { ...person('a', 'Asha'), team: 'maintenance' },
      { ...person('d', 'Dev'), team: 'maintenance', active: false },
    ] as PersonAdmin[];
    const sorted = [...rows].sort((x, y) =>
      String(team.sortKey!(x, ctx)).localeCompare(String(team.sortKey!(y, ctx))),
    );
    expect(sorted.map((row) => row.name)).toEqual(['Asha', 'Chirag', 'Bina', 'Dev']);
  });

  it('puts Set level first, names everyone and their level now, and refuses a person with no login by name', async () => {
    const action = spec.bulk!.actions[0]!;
    expect(action.id).toBe('level');
    expect(action.preview!([person('a', 'Asha'), person('b', 'Bina')], ctx)).toContain(
      'Asha (people.role.technician)',
    );
    await expect(action.run(person('c', 'Chirag'), { level: 'supervisor' })).rejects.toThrow(
      'Chirag',
    );
    expect(spec.bulk!.actions.map((a) => a.id)).toEqual(['level', 'shift', 'signOut', 'off']);
  });
});
