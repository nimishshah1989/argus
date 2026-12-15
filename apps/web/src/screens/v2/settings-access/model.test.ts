import { describe, expect, it } from 'vitest';
import { DEFAULT_GRANTS } from '@uptimo/domain';
import { accessEn } from '@uptimo/shared/i18n/access.en';
import { ACCESS_MAP, LOGINS, STORE_KEEPER } from './fixture-rows.js';
import {
  accessTakeaway,
  candidates,
  draftOf,
  isDirty,
  loginsOn,
  mayDelete,
  partRows,
  patchOf,
  roleTag,
  setLevel,
  toggleRight,
} from './model.js';

const role = (key: string) => ACCESS_MAP.roles.find((r) => r.key === key)!;
const level = (key: string, part: string, held = role(key).capabilities) =>
  partRows(ACCESS_MAP, role(key), held).find((p) => p.id === part)!.level;

describe('the access map screen (S65)', () => {
  it('reads each part of a role as None, View, Edit or Custom', () => {
    expect(level('admin', 'people')).toBe('edit');
    expect(level('operator', 'analytics')).toBe('none');
    expect(level('store_keeper', 'board')).toBe('custom');
    expect(level('store_keeper', 'tickets')).toBe('view');
    expect(level('technician', 'tickets')).toBe('custom');
  });

  it('sets one part to a level and leaves the other parts alone', () => {
    const before = role('technician').capabilities;
    const after = setLevel(before, 'tickets', 'view', []);
    expect(level('technician', 'tickets', after)).toBe('view');
    expect(level('technician', 'reports', after)).toBe(level('technician', 'reports'));
    expect(setLevel(before, 'tickets', 'none', []).some((k) => k.startsWith('tickets.'))).toBe(
      false,
    );
  });

  it("never empties the admin's own floor: People set to None keeps the two locked rights", () => {
    const admin = role('admin');
    const after = setLevel(admin.capabilities, 'people', 'none', ACCESS_MAP.adminFloor);
    expect(after).toEqual(expect.arrayContaining([...ACCESS_MAP.adminFloor]));
    expect(toggleRight(after, 'people.access_map', ACCESS_MAP.adminFloor)).toEqual(after);
    const row = partRows(ACCESS_MAP, admin, after).find((p) => p.id === 'people')!;
    expect(row.rights.filter((r) => r.locked).map((r) => r.key)).toEqual([
      ...ACCESS_MAP.adminFloor,
    ]);
    expect(row.level).toBe('custom');
  });

  it('does not lock those rights on any other role', () => {
    const made = partRows(ACCESS_MAP, STORE_KEEPER, STORE_KEEPER.capabilities);
    expect(made.flatMap((p) => p.rights).some((r) => r.locked)).toBe(false);
  });

  it('ticks and unticks one right, and ignores a key the product does not know', () => {
    const on = toggleRight([], 'money.view', []);
    expect(on).toEqual(['money.view']);
    expect(toggleRight(on, 'money.view', [])).toEqual([]);
    expect(toggleRight(on, 'made.up', [])).toEqual(on);
  });

  it('has something to save only when the rights or a plant-made name changed', () => {
    const made = draftOf(STORE_KEEPER);
    expect(isDirty(STORE_KEEPER, made)).toBe(false);
    expect(patchOf(STORE_KEEPER, { ...made, name: ' Stores ' })).toEqual({ name: 'Stores' });
    const fewer = { ...made, capabilities: ['board.view'] };
    expect(isDirty(STORE_KEEPER, fewer)).toBe(true);
    expect(patchOf(STORE_KEEPER, fewer)).toEqual({ capabilities: ['board.view'] });
    // a built-in role has no name of its own to change
    expect(isDirty(role('head'), { name: 'Boss', capabilities: [...DEFAULT_GRANTS.head] })).toBe(
      false,
    );
  });

  it('counts the roles that differ from the built-in rules and tags each role', () => {
    expect(accessTakeaway(ACCESS_MAP.roles)).toEqual({ count: 8, changed: 2 });
    expect(roleTag(role('supervisor'))).toBe('changed');
    expect(roleTag(role('head'))).toBe('builtIn');
    expect(roleTag(STORE_KEEPER)).toBe('made');
  });

  it('lets only an unused plant-made role be deleted', () => {
    expect(mayDelete(STORE_KEEPER)).toBe(false);
    expect(mayDelete({ ...STORE_KEEPER, logins: 0 })).toBe(true);
    expect(mayDelete({ ...role('board'), logins: 0 })).toBe(false);
  });

  it('lists who is on a plant-made role and who can be given it', () => {
    expect(loginsOn(STORE_KEEPER, LOGINS).map((l) => l.username)).toEqual(['stores']);
    expect(candidates(STORE_KEEPER, LOGINS).map((l) => l.username)).toEqual([
      'floor.phone',
      'tech.one',
    ]);
    expect(candidates({ ...STORE_KEEPER, base: 'admin' }, LOGINS).map((l) => l.username)).toEqual([
      'tech.one',
    ]);
    expect(candidates(role('head'), LOGINS)).toEqual([]);
  });

  it('has words for every part and every right the server can list', () => {
    const words = accessEn as Record<string, string>;
    for (const part of ACCESS_MAP.modules) {
      expect(words[`access.module.${part.id}`], part.id).toBeTruthy();
      expect(words[`access.module.${part.id}.sub`], part.id).toBeTruthy();
      for (const right of part.capabilities)
        expect(words[`access.cap.${right.key}`], right.key).toBeTruthy();
    }
  });
});

describe('a part with nothing to change', () => {
  it('offers None and View only, and reads View when every right is held', () => {
    const rows = partRows(ACCESS_MAP, role('head'), role('head').capabilities);
    const money = rows.find((p) => p.id === 'money')!;
    expect(money.levels).toEqual(['none', 'view']);
    expect(money.level).toBe('view');
    expect(rows.find((p) => p.id === 'tickets')!.levels).toEqual(['none', 'view', 'edit']);
  });
});
