import { describe, expect, it } from 'vitest';
import type { User } from '@uptimo/shared/auth';
import { canSetUpCompany } from './jobs-access.js';

const user = (role: string, over: Partial<User> = {}): User => ({
  id: 'login-1',
  username: role,
  name: role,
  title: null,
  role,
  shared: false,
  actingPersonId: 'person-1',
  ...over,
});

/** The Company setup entry is listed only for who the setup API lets in. */
describe('canSetUpCompany', () => {
  it('lists Company setup for the admin on a personal login', () => {
    expect(canSetUpCompany(user('admin'))).toBe(true);
  });

  it('hides it from the head, from every other role, on a shared phone and before the person is known', () => {
    for (const role of ['head', 'operator', 'technician', 'supervisor', 'plant_head', 'board'])
      expect(canSetUpCompany(user(role)), role).toBe(false);
    expect(canSetUpCompany(user('admin', { shared: true }))).toBe(false);
    expect(canSetUpCompany(undefined)).toBe(false);
  });
});
