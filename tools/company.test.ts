import { describe, expect, it } from 'vitest';
import { checkNewCompany, companyPhone } from '../apps/server/src/seed/company-new.js';
import { assertWriteAllowed, parseCompanyArgs } from './company.js';

describe('company:new arguments', () => {
  it('reads a company, its admin and the flags', () => {
    expect(
      parseCompanyArgs([
        'new',
        'resource',
        'Resource Test Engineering',
        '--admin',
        'A. Test Admin',
        '--phone',
        '98765 43210',
        '--language',
        'gu',
        '--allow-remote',
        '--production-confirm',
      ]),
    ).toEqual({
      command: 'new',
      company: {
        slug: 'resource',
        name: 'Resource Test Engineering',
        language: 'gu',
        admin: { name: 'A. Test Admin', phone: '98765 43210', username: 'admin' },
      },
      allowRemote: true,
      productionConfirm: true,
    });
  });

  it('needs the admin, and refuses unknown or repeated flags', () => {
    expect(() => parseCompanyArgs(['new', 'resource', 'Resource'])).toThrow('--admin');
    expect(() =>
      parseCompanyArgs(['new', 'resource', 'Resource', '--admin', 'X', '--force']),
    ).toThrow('unknown or repeated argument --force');
    expect(() =>
      parseCompanyArgs(['new', 'resource', 'Resource', '--admin', 'X', '--admin', 'Y']),
    ).toThrow('repeated');
    expect(() => parseCompanyArgs(['delete', 'cosmos'])).toThrow('usage');
    expect(() => parseCompanyArgs(['list', '--production-confirm'])).toThrow('usage');
  });

  it('writes to a remote database only on staging or with --production-confirm', () => {
    const remote = { allowRemote: true, productionConfirm: false };
    expect(() => assertWriteAllowed(remote, {})).toThrow('--production-confirm');
    expect(() => assertWriteAllowed(remote, { APP_ENV: 'production' })).toThrow();
    expect(() => assertWriteAllowed(remote, { APP_ENV: 'staging' })).not.toThrow();
    expect(() => assertWriteAllowed({ ...remote, productionConfirm: true }, {})).not.toThrow();
    expect(() =>
      assertWriteAllowed({ allowRemote: false, productionConfirm: false }, {}),
    ).not.toThrow();
  });
});

describe('a new company', () => {
  const ok = {
    slug: 'resource',
    name: '  Resource   Test  Engineering ',
    language: 'en' as const,
    admin: { name: 'Test Admin', phone: null, username: 'admin' },
  };

  it('tidies the name and keeps a good slug', () => {
    expect(checkNewCompany(ok).name).toBe('Resource Test Engineering');
  });

  it('refuses slugs that cannot be an address or belong to the product', () => {
    for (const slug of ['Resource', 'r', '1abc', 'res_ource', 'resource-', 'a'.repeat(31)])
      expect(() => checkNewCompany({ ...ok, slug })).toThrow('cannot be an address');
    for (const slug of ['demo', 'www', 'api', 'staging'])
      expect(() => checkNewCompany({ ...ok, slug })).toThrow('kept for the product');
  });

  it('keeps an Indian mobile as ten digits and refuses anything else', () => {
    expect(companyPhone('+91 98765 43210')).toBe('9876543210');
    expect(companyPhone('919876543210')).toBe('9876543210');
    expect(companyPhone('(987) 654-3210')).toBe('9876543210');
    for (const bad of ['12345', '0265 2345678', '5876543210', '98765432101'])
      expect(() => companyPhone(bad)).toThrow('10-digit');
  });

  it('refuses a bad username or language', () => {
    expect(() => checkNewCompany({ ...ok, admin: { ...ok.admin, username: 'A B' } })).toThrow(
      'username',
    );
    expect(() => checkNewCompany({ ...ok, language: 'fr' as unknown as 'en' })).toThrow('language');
  });
});
