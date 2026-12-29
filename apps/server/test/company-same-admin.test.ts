import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/modules/identity/index.js';
import { createCompany } from '../src/seed/company-new.js';
import { startTestDb, type TestDb } from './harness.js';

/**
 * One person who is admin of two companies on one server (infra/COMPANIES.md): the first company already has a login
 * for the person's email, then `company:new` makes the second company with the same email and phone for its admin.
 * Each address signs into its own company only, and a password change or an admin's reset in one company leaves the
 * other's login as it was. Every name, email, phone and password here is invented.
 */

type App = Awaited<ReturnType<typeof buildApp>>;
type Slug = 'cosmos' | 'resource';

const EMAIL = 'owner.one@example.com';
const PHONE = '9123400001';
const COSMOS_PASSWORD = 'cedar-window-amber-17';
const RESOURCE_NEW = 'harbour-violet-stone-58';
const COSMOS_RESET = 'meadow-copper-lamp-90';

let db: TestDb;
let app: App;
let resourcePrinted = '';
let cosmosOwnerToken = '';
let cosmosLoginId = '';

const host = (slug: Slug) => `${slug}.uptimo.example.com`;

const signIn = (slug: Slug, username: string, password: string) =>
  app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    headers: { host: host(slug), 'content-type': 'application/json' },
    payload: { username, password },
  });

async function token(slug: Slug, username: string, password: string): Promise<string> {
  const res = await signIn(slug, username, password);
  expect(res.statusCode, res.body).toBe(200);
  return res.json().token as string;
}

async function changePassword(slug: Slug, bearer: string, old: string, password: string) {
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/password',
    headers: {
      host: host(slug),
      'content-type': 'application/json',
      authorization: `Bearer ${bearer}`,
    },
    payload: { old, password },
  });
  expect(res.statusCode, res.body).toBeLessThan(300);
}

beforeAll(async () => {
  db = await startTestDb();
  const cosmos = await createCompany(db.admin, {
    slug: 'cosmos',
    name: 'Cosmos Test Works',
    language: 'en',
    admin: { name: 'Cosmos Owner', phone: null, username: 'owner' },
  });
  // The person's existing login on the first company, as it is there today: their email, their phone.
  const person = (
    await db.admin.query(
      "INSERT INTO person (tenant_id, name, team, phone) VALUES ($1, 'Owner One', 'maintenance', $2) RETURNING id",
      [cosmos.tenantId, PHONE],
    )
  ).rows[0] as { id: string };
  cosmosLoginId = (
    await db.admin.query(
      `INSERT INTO login (tenant_id, person_id, username, password_hash, role)
       VALUES ($1, $2, $3, $4, 'admin') RETURNING id`,
      [cosmos.tenantId, person.id, EMAIL, await hashPassword(COSMOS_PASSWORD)],
    )
  ).rows[0].id as string;
  const resource = await createCompany(db.admin, {
    slug: 'resource',
    name: 'Resource Test Engineering',
    language: 'en',
    admin: { name: 'Owner One', phone: PHONE, username: EMAIL },
  });
  resourcePrinted = resource.password;
  app = await buildApp({ pool: db.app, logger: false, rateLimitMax: 100000 });
  cosmosOwnerToken = await token('cosmos', 'owner', cosmos.password);
  await changePassword('cosmos', cosmosOwnerToken, cosmos.password, 'birch-lantern-ochre-33');
  cosmosOwnerToken = await token('cosmos', 'owner', 'birch-lantern-ochre-33');
}, 180_000);

afterAll(async () => {
  await app?.close();
  await db?.stop();
});

describe('the same person as admin of two companies', () => {
  it('lets company:new give the second company the email and phone the first already uses', async () => {
    const rows = (
      await db.admin.query(
        `SELECT t.slug, l.username, p.phone FROM login l JOIN tenant t ON t.id = l.tenant_id
           JOIN person p ON p.id = l.person_id WHERE l.username = $1 ORDER BY t.slug`,
        [EMAIL],
      )
    ).rows;
    expect(rows).toEqual([
      { slug: 'cosmos', username: EMAIL, phone: PHONE },
      { slug: 'resource', username: EMAIL, phone: PHONE },
    ]);
  });

  it('signs each address into its own company only', async () => {
    expect((await signIn('cosmos', EMAIL, COSMOS_PASSWORD)).statusCode).toBe(200);
    expect((await signIn('resource', EMAIL, COSMOS_PASSWORD)).statusCode).toBe(401);
    expect((await signIn('cosmos', EMAIL, resourcePrinted)).statusCode).toBe(401);
    // Sign-in names are not case-sensitive, as people type them on a phone.
    expect((await signIn('cosmos', EMAIL.toUpperCase(), COSMOS_PASSWORD)).statusCode).toBe(200);
  });

  it("changes one company's password without touching the other's", async () => {
    const first = await token('resource', EMAIL, resourcePrinted);
    await changePassword('resource', first, resourcePrinted, RESOURCE_NEW);
    expect((await signIn('resource', EMAIL, RESOURCE_NEW)).statusCode).toBe(200);
    expect((await signIn('cosmos', EMAIL, RESOURCE_NEW)).statusCode).toBe(401);
    expect((await signIn('cosmos', EMAIL, COSMOS_PASSWORD)).statusCode).toBe(200);
  });

  it("lets one company's admin reset the person's password there only", async () => {
    const reset = await app.inject({
      method: 'PUT',
      url: `/api/v1/logins/${cosmosLoginId}`,
      headers: {
        host: host('cosmos'),
        'content-type': 'application/json',
        authorization: `Bearer ${cosmosOwnerToken}`,
      },
      payload: { temporaryPassword: COSMOS_RESET },
    });
    expect(reset.statusCode, reset.body).toBeLessThan(300);
    expect((await signIn('cosmos', EMAIL, COSMOS_RESET)).statusCode).toBe(200);
    expect((await signIn('cosmos', EMAIL, COSMOS_PASSWORD)).statusCode).toBe(401);
    expect((await signIn('resource', EMAIL, RESOURCE_NEW)).statusCode).toBe(200);
    expect((await signIn('resource', EMAIL, COSMOS_RESET)).statusCode).toBe(401);
  });

  it("does not let one company's admin reach the other company's login", async () => {
    const resourceLogin = (
      await db.admin.query(
        "SELECT l.id FROM login l JOIN tenant t ON t.id = l.tenant_id WHERE t.slug = 'resource' AND l.username = $1",
        [EMAIL],
      )
    ).rows[0].id as string;
    const reach = await app.inject({
      method: 'PUT',
      url: `/api/v1/logins/${resourceLogin}`,
      headers: {
        host: host('cosmos'),
        'content-type': 'application/json',
        authorization: `Bearer ${cosmosOwnerToken}`,
      },
      payload: { temporaryPassword: 'pine-signal-dusk-71' },
    });
    expect(reach.statusCode).toBe(404);
    expect((await signIn('resource', EMAIL, RESOURCE_NEW)).statusCode).toBe(200);
  });
});
