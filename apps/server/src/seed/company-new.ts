import type { Pool } from 'pg';
import {
  hashPassword,
  insertPeople,
  insertTenant,
  lockTenantBySlug,
  tenantsOnPlan,
} from '../modules/identity/index.js';
import { insertSettings } from '../modules/plant/seed.js';
import { settingsFor } from './cosmos.js';
import { withEmergencyLine } from './emergency-line.js';
import { USERNAME_PATTERN } from '@uptimo/shared';
import { trialPassword } from './demo-trials.js';

/**
 * A new paying company on the shared server (infra/COMPANIES.md): an empty company with one admin login, beside every
 * other company in the same database. Row security keeps each company's rows to itself (ADR D17); the address
 * `<slug>.<domain>` picks the company (tenantSlugFromHost). Its machines, people and plans come afterwards through
 * company setup, so nothing here is invented. It never touches another company, and it refuses a slug that exists.
 */

export interface NewCompany {
  slug: string;
  name: string;
  language: 'en' | 'gu' | 'hi';
  admin: { name: string; phone: string | null; username: string };
}

export interface CreatedCompany {
  tenantId: string;
  slug: string;
  username: string;
  /** Shown once; the admin must change it at the first sign-in. */
  password: string;
}

export interface CompanyRow {
  slug: string;
  name: string;
  plan: string;
  status: string;
}

/** A company's slug is the first label of its address, so it is the same shape a browser and a certificate accept. */
const SLUG = /^[a-z][a-z0-9-]{1,28}[a-z0-9]$/;
/** Labels that read as part of the product or its other addresses (the demo's zone is `demo.<domain>`). */
const RESERVED = new Set([
  'demo',
  'www',
  'api',
  'app',
  'admin',
  'mail',
  'staging',
  'status',
  'support',
]);
const LANGUAGES = new Set(['en', 'gu', 'hi']);

export function assertCompanySlug(slug: string): void {
  if (!SLUG.test(slug))
    throw new Error(
      `company: "${slug}" cannot be an address; use 3 to 30 small letters, digits and dashes, starting with a letter`,
    );
  if (RESERVED.has(slug))
    throw new Error(`company: "${slug}" is kept for the product; choose another`);
}

/** Ten digits for an Indian mobile, with or without +91 and spaces; anything else is refused, never guessed. */
export function companyPhone(text: string): string {
  const digits = text.replace(/[\s()-]/g, '').replace(/^\+?91(?=\d{10}$)/, '');
  if (!/^[6-9]\d{9}$/.test(digits))
    throw new Error(`company: "${text}" is not a 10-digit mobile number`);
  return digits;
}

export function checkNewCompany(input: NewCompany): NewCompany {
  assertCompanySlug(input.slug);
  const name = input.name.trim().replace(/\s+/g, ' ');
  if (name.length < 2 || name.length > 120)
    throw new Error('company: the name needs 2 to 120 characters');
  if (!LANGUAGES.has(input.language)) throw new Error('company: language is en, gu or hi');
  const adminName = input.admin.name.trim().replace(/\s+/g, ' ');
  if (adminName.length < 2 || adminName.length > 80)
    throw new Error("company: the admin's name needs 2 to 80 characters");
  const username = input.admin.username.trim().toLowerCase();
  if (!USERNAME_PATTERN.test(username))
    throw new Error(
      'company: the admin username is 3 to 60 small letters, digits, dots, dashes or underscores, or an email',
    );
  return {
    ...input,
    name,
    admin: {
      name: adminName,
      username,
      phone: input.admin.phone === null ? null : companyPhone(input.admin.phone),
    },
  };
}

/**
 * Creates the company and its admin in one transaction. `owner` is the database owner's login (the app's logins
 * cannot write the tenant row). A slug that exists, in any status, is refused and nothing is written.
 */
export async function createCompany(owner: Pool, input: NewCompany): Promise<CreatedCompany> {
  const company = checkNewCompany(input);
  const password = trialPassword();
  const passwordHash = await hashPassword(password);
  const client = await owner.connect();
  try {
    await client.query('BEGIN');
    if (await lockTenantBySlug(client, company.slug))
      throw new Error(`company: "${company.slug}" already exists; nothing was changed`);
    const tenantId = await insertTenant(client, {
      slug: company.slug,
      name: company.name,
      language: company.language,
      timeZone: 'Asia/Kolkata',
    });
    // Row security filters every login but a superuser, the database owner on RDS included: name the company.
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantId]);
    await insertPeople(
      client,
      tenantId,
      [
        {
          name: company.admin.name,
          team: 'maintenance',
          title: 'Admin',
          phone: company.admin.phone,
          defaultShift: null,
          login: { username: company.admin.username, role: 'admin' },
        },
      ],
      { passwordHash, mustChangePassword: true },
    );
    // English and Hindi on the emergency screens; the Gujarati line only for a Gujarati company (Nimish, 30 Dec).
    const settings = withEmergencyLine(
      settingsFor({}).map(([key, value]): [string, unknown] =>
        key === 'language' ? [key, company.language] : [key, value],
      ),
      company.language === 'gu',
    );
    await insertSettings(client, tenantId, settings);
    // No ticket counter row: the first breakdown is BD-0001 (allocateRef starts a missing counter at 1).
    await client.query('COMMIT');
    return { tenantId, slug: company.slug, username: company.admin.username, password };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

/** Every company in this database (an empty prefix matches every plan), oldest first by slug within a plan. */
export async function listCompanies(owner: Pool): Promise<CompanyRow[]> {
  return tenantsOnPlan(owner, '');
}
