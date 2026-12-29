import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { routeTable } from '../src/kernel/index.js';
import { jobTenantIds } from '../src/modules/identity/index.js';
import { createCompany, listCompanies } from '../src/seed/company-new.js';
import { startTestDb, type TestDb } from './harness.js';

/**
 * Two real companies on one server (infra/COMPANIES.md): both made by `company:new`, then every GET the API has is
 * called as the second company's admin, at its own address, with the first company's ids put in every path
 * parameter. No reply may carry anything of the first company's. The same sweep as the first company finds its own
 * rows, so the check cannot pass by reading nothing. Every name, number and code here is invented.
 */

type App = Awaited<ReturnType<typeof buildApp>>;

/** Text that appears only in the first company's rows. */
const MARK = 'Qzmarkcosmos';
const MARK_PHONE = '9123456780';
const MACHINE_CODE = 'QZM-77';
const NEW_PASSWORD = 'river-lantern-quiet-42';

let db: TestDb;
let app: App;
const ids: Record<string, string> = {};
const tokens: Record<'cosmos' | 'resource', string> = { cosmos: '', resource: '' };

const host = (slug: string) => `${slug}.uptimo.example.com`;

async function signIn(slug: 'cosmos' | 'resource', username: string, password: string) {
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    headers: { host: host(slug), 'content-type': 'application/json' },
    payload: { username, password },
  });
  return res;
}

/** The first sign-in with the printed password, the forced change, then a fresh sign-in. */
async function firstSignIn(slug: 'cosmos' | 'resource', username: string, password: string) {
  const first = await signIn(slug, username, password);
  expect(first.statusCode, first.body).toBe(200);
  const changed = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/password',
    headers: {
      host: host(slug),
      'content-type': 'application/json',
      authorization: `Bearer ${first.json().token}`,
    },
    payload: { old: password, password: NEW_PASSWORD },
  });
  expect(changed.statusCode, changed.body).toBeLessThan(300);
  const again = await signIn(slug, username, NEW_PASSWORD);
  expect(again.statusCode, again.body).toBe(200);
  return again.json().token as string;
}

const get = (url: string, slug: 'cosmos' | 'resource', token: string) =>
  app.inject({
    method: 'GET',
    url,
    headers: { host: host(slug), authorization: `Bearer ${token}` },
  });

/** The first company's rows, written as the owner the way an import would, each carrying the mark. */
async function fillCosmos(tenantId: string): Promise<void> {
  const q = async (sql: string, values: unknown[]) =>
    (await db.admin.query(sql, values)).rows[0] as { id: string } | undefined;
  ids.segment = (await q(
    "INSERT INTO segment (tenant_id, code, name) VALUES ($1, 'CNC', $2) RETURNING id",
    [tenantId, `${MARK} segment`],
  ))!.id;
  ids.group = (await q(
    "INSERT INTO machine_group (tenant_id, segment_id, code, name) VALUES ($1, $2, 'QZ', $3) RETURNING id",
    [tenantId, ids.segment, `${MARK} group`],
  ))!.id;
  ids.machine = (await q(
    "INSERT INTO machine (tenant_id, code, segment_id, group_id, cell, criticality) VALUES ($1, $2, $3, $4, $5, 'A') RETURNING id",
    [tenantId, MACHINE_CODE, ids.segment, ids.group, `${MARK} cell`],
  ))!.id;
  ids.person = (await q(
    "INSERT INTO person (tenant_id, name, team, phone) VALUES ($1, $2, 'maintenance', $3) RETURNING id",
    [tenantId, `${MARK} Fitter`, MARK_PHONE],
  ))!.id;
  ids.ticket = (await q(
    "INSERT INTO ticket (tenant_id, ref, kind, status, machine_id, problem, reported_at, severity) VALUES ($1, 'BD-0001', 'stopped', 'open', $2, $3, now(), 'S2') RETURNING id",
    [tenantId, ids.machine, `${MARK} spindle seized`],
  ))!.id;
  ids.item = (await q(
    "INSERT INTO list_item (tenant_id, list, code, label) VALUES ($1, 'wait_reason', 'qz', $2) RETURNING id",
    [tenantId, `${MARK} waiting`],
  ))!.id;
  await q("INSERT INTO glossary_term (tenant_id, source, english) VALUES ($1, 'ક્યુઝેડ', $2)", [
    tenantId,
    `${MARK} term`,
  ]);
}

beforeAll(async () => {
  db = await startTestDb();
  const cosmos = await createCompany(db.admin, {
    slug: 'cosmos',
    name: 'Cosmos Test Works',
    language: 'gu',
    admin: { name: 'Cosmos Admin', phone: null, username: 'admin' },
  });
  const resource = await createCompany(db.admin, {
    slug: 'resource',
    name: 'Resource Test Engineering',
    language: 'en',
    admin: { name: 'Resource Admin', phone: '+91 98765 43210', username: 'admin' },
  });
  await fillCosmos(cosmos.tenantId);
  app = await buildApp({ pool: db.app, logger: false, rateLimitMax: 100000 });
  tokens.cosmos = await firstSignIn('cosmos', 'admin', cosmos.password);
  tokens.resource = await firstSignIn('resource', 'admin', resource.password);
  // A logo for the first company, through the app, so a file of its own exists to be asked for.
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
    'base64',
  );
  const logo = await app.inject({
    method: 'PUT',
    url: '/api/v1/company/logo',
    headers: {
      host: host('cosmos'),
      'content-type': 'image/png',
      authorization: `Bearer ${tokens.cosmos}`,
    },
    payload: png,
  });
  expect(logo.statusCode, logo.body).toBeLessThan(300);
  ids.logo = (
    await db.admin.query("SELECT id FROM file WHERE kind = 'logo' AND tenant_id = $1", [
      cosmos.tenantId,
    ])
  ).rows[0].id as string;
}, 240_000);

afterAll(async () => {
  await app?.close();
  await db?.stop();
});

/** Every GET path, with each path parameter filled by each of the first company's values that could fit it. */
function sweepUrls(): string[] {
  const fill: Record<string, string[]> = {
    id: Object.values(ids),
    key: ['language', 'features', 'team_shifts', MARK],
    code: [MACHINE_CODE],
    list: ['wait_reason', 'maint_code'],
    step: ['machines', 'people', 'segments'],
    moveId: ['00000000-0000-0000-0000-000000000001'],
    ref: ['BD-0001'],
  };
  const urls: string[] = [];
  for (const route of routeTable(app)) {
    // The chat stream holds its reply open for as long as the screen is open; its events are checked in the chat tests.
    if (route.method !== 'GET' || route.url.endsWith('/stream')) continue;
    let variants = [route.url];
    for (const param of route.url.match(/:[A-Za-z]+/g) ?? []) {
      const values = fill[param.slice(1)] ?? [MARK];
      variants = variants.flatMap((url) => values.map((value) => url.replace(param, value)));
    }
    urls.push(...variants.map((url) => url.replace(/\*$/, 'x')));
  }
  return urls;
}

const leaks = (body: string): boolean =>
  body.includes(MARK) || body.includes(MARK_PHONE) || body.includes(MACHINE_CODE);

describe('two companies on one server', () => {
  it('are both listed, and both get the nightly jobs', async () => {
    const companies = await listCompanies(db.admin);
    expect(companies.map((c) => [c.slug, c.status])).toEqual([
      ['cosmos', 'active'],
      ['resource', 'active'],
    ]);
    expect((await jobTenantIds(db.app)).length).toBe(2);
  });

  it('refuses a slug that exists, a reserved one and a bad phone, writing nothing', async () => {
    const base = { name: 'X Works', language: 'en' as const };
    const admin = { name: 'X Admin', phone: null, username: 'admin' };
    await expect(createCompany(db.admin, { ...base, slug: 'resource', admin })).rejects.toThrow(
      'already exists',
    );
    await expect(createCompany(db.admin, { ...base, slug: 'demo', admin })).rejects.toThrow(
      'kept for the product',
    );
    await expect(
      createCompany(db.admin, { ...base, slug: 'xworks', admin: { ...admin, phone: '12345' } }),
    ).rejects.toThrow('10-digit');
    expect((await listCompanies(db.admin)).length).toBe(2);
  });

  it("stores the admin's phone as ten digits and makes them change the printed password", async () => {
    const row = (
      await db.admin.query(
        `SELECT p.phone, l.role, l.must_change_password FROM person p JOIN login l ON l.person_id = p.id
          JOIN tenant t ON t.id = p.tenant_id WHERE t.slug = 'resource'`,
      )
    ).rows[0];
    // The change above cleared the flag; the phone was given as "+91 98765 43210".
    expect(row).toEqual({ phone: '9876543210', role: 'admin', must_change_password: false });
  });

  it("will not sign one company's login in at the other's address", async () => {
    // Same username and the same new password in both companies: the address alone decides.
    const res = await signIn('resource', 'admin', NEW_PASSWORD);
    expect(res.statusCode).toBe(200);
    expect((await get('/api/v1/auth/me', 'resource', tokens.cosmos)).statusCode).toBe(401);
    expect((await get('/api/v1/auth/me', 'cosmos', tokens.resource)).statusCode).toBe(401);
    expect((await get('/api/v1/auth/me', 'resource', tokens.resource)).statusCode).toBe(200);
    const unknown = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      headers: { host: host('nosuchco'), 'content-type': 'application/json' },
      payload: { username: 'admin', password: NEW_PASSWORD },
    });
    expect(unknown.statusCode).toBe(404);
  });

  it("shows each address its own company's logo and no other", async () => {
    const logo = (slug: 'cosmos' | 'resource') =>
      app.inject({ method: 'GET', url: '/api/v1/brand/logo', headers: { host: host(slug) } });
    expect((await logo('cosmos')).statusCode).toBe(200);
    expect((await logo('resource')).statusCode).toBe(404);
    const asked = await get(`/api/v1/files/${ids.logo}`, 'resource', tokens.resource);
    expect(asked.statusCode).not.toBe(200);
  });

  it("gives the second company nothing of the first's from any GET in the API", async () => {
    const urls = sweepUrls();
    expect(urls.length).toBeGreaterThan(200);
    const leaked: string[] = [];
    const served = new Set<number>();
    for (const url of urls) {
      const res = await get(url, 'resource', tokens.resource);
      served.add(res.statusCode);
      if (leaks(res.body)) leaked.push(`${url} -> ${res.statusCode}`);
    }
    expect(leaked).toEqual([]);
    // The sweep really ran as a signed-in admin: most calls answered, not all refused.
    expect(served.has(200)).toBe(true);
  }, 120_000);

  it("finds the first company's own rows with the same sweep, so the check above is not empty", async () => {
    const found: string[] = [];
    for (const url of sweepUrls()) {
      const res = await get(url, 'cosmos', tokens.cosmos);
      if (res.statusCode === 200 && leaks(res.body)) found.push(url);
    }
    expect(found.length).toBeGreaterThan(10);
  }, 120_000);
});
