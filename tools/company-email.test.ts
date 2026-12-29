import { describe, expect, it } from 'vitest';
import { checkNewCompany } from '../apps/server/src/seed/company-new.js';

/** company:new takes an email as the admin's sign-in name (Nimish, 29 Dec: Resource's admin signs in with one). */
describe('a new company admin with an email for a username', () => {
  const company = (username: string) => ({
    slug: 'resource',
    name: 'Resource Test Engineering',
    language: 'en' as const,
    admin: { name: 'Owner One', phone: null, username },
  });

  it('takes an email, and keeps it in small letters', () => {
    expect(checkNewCompany(company('owner.one@example.com')).admin.username).toBe(
      'owner.one@example.com',
    );
    expect(checkNewCompany(company('Owner.One@Example.com')).admin.username).toBe(
      'owner.one@example.com',
    );
  });

  it('still refuses spaces and other signs', () => {
    for (const bad of ['owner one', 'ow', 'owner#1', 'owner/one'])
      expect(() => checkNewCompany(company(bad))).toThrow('username');
  });
});
