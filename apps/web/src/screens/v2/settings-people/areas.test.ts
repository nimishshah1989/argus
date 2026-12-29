import { describe, expect, it } from 'vitest';
import { CAPABILITY_KEYS, DEFAULT_GRANTS } from '@uptimo/domain';
import type { AccessRole } from '@uptimo/shared/access';
import type { LoginAdmin } from '@uptimo/shared/people';
import {
  ALWAYS,
  AREA_IDS,
  AREAS,
  areaState,
  capsOfArea,
  subState,
  withArea,
  withSub,
} from './areas.js';
import { ENGINEER_NAME, grantsOfLevel, loginsOnLevel, planAccess, standingOf } from './levels.js';

const role = (
  key: string,
  caps: readonly string[],
  extra: Partial<AccessRole> = {},
): AccessRole => ({
  key,
  id: null,
  name: null,
  base: key as AccessRole['base'],
  system: true,
  changed: false,
  capabilities: [...caps],
  logins: 0,
  ...extra,
});
const CHAT = { area: 'floor', sub: 'chat' } as const;
const ROLES: AccessRole[] = Object.entries(DEFAULT_GRANTS).map(([key, caps]) => role(key, caps));
const login = (id: string, r: string, extra: Partial<LoginAdmin> = {}): LoginAdmin => ({
  id,
  username: id,
  role: r as LoginAdmin['role'],
  accessRoleId: null,
  shared: false,
  personId: `p-${id}`,
  cell: null,
  mustChangePassword: false,
  active: true,
  lastSignInAt: null,
  ...extra,
});

describe('the four access switches', () => {
  it('cover every capability exactly once, with the few every login keeps', () => {
    const mapped = [...AREA_IDS.flatMap(capsOfArea), ...ALWAYS];
    expect(new Set(mapped).size).toBe(mapped.length);
    expect([...mapped].sort()).toEqual([...CAPABILITY_KEYS].sort());
  });

  it('read the built-in roles as they stand: a supervisor has Analytics today, an operator only the Floor', () => {
    expect(areaState(DEFAULT_GRANTS.supervisor, 'analytics')).not.toBe('off');
    expect(areaState(DEFAULT_GRANTS.operator, 'desk')).toBe('off');
    expect(areaState(DEFAULT_GRANTS.operator, 'analytics')).toBe('off');
    expect(areaState(DEFAULT_GRANTS.admin, 'settings')).toBe('on');
  });

  it('change only the sub-right switched, never the rest', () => {
    const before = DEFAULT_GRANTS.technician;
    const after = withSub(before, CHAT, false);
    expect(after).not.toContain('conversation.use');
    expect(after.filter((c) => c !== 'conversation.use')).toEqual(
      before.filter((c) => c !== 'conversation.use'),
    );
    expect(subState(withSub(after, CHAT, true), 'floor', 'chat')).toBe('on');
  });

  it('a master switch gives or takes the whole area, keeping what an admin can never lose', () => {
    expect(areaState(withArea([], 'analytics', true), 'analytics')).toBe('on');
    const keep = ['people.manage', 'people.access_map'];
    const off = withArea(DEFAULT_GRANTS.admin, 'settings', false, keep);
    expect(off).toEqual(expect.arrayContaining(keep));
    expect(off).not.toContain('settings.lists');
    expect(Object.keys(AREAS)).toEqual(['floor', 'desk', 'analytics', 'settings']);
  });
});

describe('levels and who a change reaches', () => {
  const logins = [login('a', 'technician'), login('b', 'technician'), login('c', 'supervisor')];

  it('Engineer, before it exists, is the supervisor plus all of Analytics', () => {
    const grants = grantsOfLevel('engineer', ROLES);
    expect(grants).toEqual(expect.arrayContaining([...DEFAULT_GRANTS.supervisor, 'money.view']));
    expect(areaState(grants, 'analytics')).toBe('on');
  });

  it('moving onto a level as it stands changes only that person', () => {
    const plan = planAccess({
      login: logins[0]!,
      level: 'supervisor',
      grants: DEFAULT_GRANTS.supervisor,
      everyone: false,
      logins,
      roles: ROLES,
    });
    expect(plan.kind).toBe('level');
  });

  it('changing a level for everyone names every login on it first', () => {
    const grants = withSub(DEFAULT_GRANTS.technician, CHAT, false);
    const plan = planAccess({
      login: logins[0]!,
      level: 'technician',
      grants,
      everyone: true,
      logins,
      roles: ROLES,
    });
    expect(plan.kind).toBe('everyone');
    expect(plan.kind === 'everyone' && plan.logins.map((l) => l.id)).toEqual(['a', 'b']);
  });

  it('a change for one person reuses a plant-made role with the same rights, else makes one', () => {
    const grants = withSub(DEFAULT_GRANTS.technician, CHAT, false);
    const fresh = planAccess({
      login: logins[0]!,
      level: 'technician',
      grants,
      everyone: false,
      logins,
      roles: ROLES,
    });
    expect(fresh.kind === 'only' && fresh.reuse).toBeUndefined();
    const made = role('k1', grants, {
      id: '11111111-1111-4111-8111-111111111111',
      name: 'Technician · B',
      base: 'technician',
      system: false,
      logins: 1,
    });
    const again = planAccess({
      login: logins[0]!,
      level: 'technician',
      grants,
      everyone: false,
      logins,
      roles: [...ROLES, made],
    });
    expect(again.kind === 'only' && again.reuse?.key).toBe('k1');
  });

  it('a login on the Engineer role reads as Engineer and counts on that level', () => {
    const eng = role('eng', grantsOfLevel('engineer', ROLES), {
      id: '22222222-2222-4222-8222-222222222222',
      name: ENGINEER_NAME,
      base: 'supervisor',
      system: false,
    });
    const on = login('e', 'supervisor', { accessRoleId: eng.id });
    expect(standingOf(on, [...ROLES, eng]).level).toBe('engineer');
    expect(loginsOnLevel('supervisor', [...logins, on], [...ROLES, eng]).map((l) => l.id)).toEqual([
      'c',
    ]);
  });
});
