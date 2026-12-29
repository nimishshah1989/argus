import { describe, expect, it } from 'vitest';
import { isSetupOnly } from '@uptimo/domain';
import type { AccessRole } from '@uptimo/shared/access';
import type { LoginAdmin } from '@uptimo/shared/people';
import {
  mayBecomeSetupOnly,
  onSetupOnly,
  setupOnlyGrants,
  setupOnlyRole,
} from './setup-only-model.js';

const role = (over: Partial<AccessRole>): AccessRole => ({
  key: 'r1',
  id: 'r1',
  name: 'Setup only',
  base: 'operator',
  system: false,
  changed: false,
  capabilities: setupOnlyGrants(),
  logins: 0,
  ...over,
});
const login = (username: string, over: Partial<LoginAdmin> = {}): LoginAdmin =>
  ({
    id: username,
    username,
    role: 'operator',
    accessRoleId: null,
    shared: false,
    personId: 'p',
    cell: null,
    mustChangePassword: false,
    active: true,
    lastSignInAt: null,
    ...over,
  }) as LoginAdmin;

describe('the "Setup only" role (ADR 0365)', () => {
  it('is found by its name among the plant-made roles only', () => {
    expect(
      setupOnlyRole([role({ system: true, id: null, name: null, key: 'operator' }), role({})])?.id,
    ).toBe('r1');
    expect(setupOnlyRole([role({ name: 'Engineer' })])).toBeUndefined();
  });

  it('lands its logins on the sheet, and no one who holds more', () => {
    expect(isSetupOnly(setupOnlyGrants())).toBe(true);
    expect(isSetupOnly(['setup.fill', 'people.manage'])).toBe(false);
    expect(isSetupOnly(['emergency.raise'])).toBe(false);
    expect(isSetupOnly(null)).toBe(false);
  });

  it('offers personal logins that are on, never an admin or a shared phone, and lists who is on it', () => {
    const r = role({});
    const logins = [
      login('zeta'),
      login('admin1', { role: 'admin' }),
      login('phone', { shared: true }),
      login('off', { active: false }),
      login('asha', { accessRoleId: 'r1' }),
      login('bina'),
    ];
    expect(mayBecomeSetupOnly(logins, r).map((l) => l.username)).toEqual(['bina', 'zeta']);
    expect(onSetupOnly(logins, r).map((l) => l.username)).toEqual(['asha']);
  });
});

describe('where a list opens (ADR 0365)', () => {
  it('opens its own page for whoever may open it, else its tab of the setup sheet', async () => {
    const { openPath } = await import('./open-list.js');
    expect(openPath('machines', 'admin')).toBe('/settings/machines');
    expect(openPath('machines', 'operator')).toBe('/settings/setup?sheet=machines');
  });
});
