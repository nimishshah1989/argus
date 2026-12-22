import { hash } from '@node-rs/argon2';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { startTestDb, type TestDb } from './harness.js';

// The readiness fuzzer (22 Dec) saved a 43-character list code through PUT /lists/:list/:code, whose code comes
// from the path, so every later read of the list broke its own reply contract (codes are 1-40 characters).
const A = '10000000-0000-0000-0000-000000000001';
const PERSON = '10000000-0000-0000-0000-000000000021';
const LOGIN = '10000000-0000-0000-0000-000000000023';
const PASSWORD = 'correct-horse-battery';

let db: TestDb;
let app: Awaited<ReturnType<typeof buildApp>>;

beforeAll(async () => {
  db = await startTestDb();
  const passwordHash = await hash(PASSWORD, {
    algorithm: 2,
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1,
  });
  await db.admin.query("INSERT INTO tenant (id, slug, name) VALUES ($1, 'cosmos', 'Cosmos')", [A]);
  await db.admin.query(
    "INSERT INTO person (id, tenant_id, name, team, title) VALUES ($1, $2, 'Admin', 'maintenance', 'Head')",
    [PERSON, A],
  );
  await db.admin.query(
    `INSERT INTO login (id, tenant_id, person_id, username, password_hash, role, shared)
     VALUES ($1, $2, $3, 'admin', $4, 'admin', false)`,
    [LOGIN, A, PERSON, passwordHash],
  );
  await db.admin.query(
    "INSERT INTO list_item (tenant_id, list, code, label, sort, active) VALUES ($1, 'wait_reason', 'spare', 'Waiting for spare', 0, true)",
    [A],
  );
  app = await buildApp({ pool: db.app, logger: false, rateLimitMax: 100000 });
}, 120_000);

afterAll(async () => {
  await app.close();
  await db.stop();
});

describe('saving a list entry by its code in the path', () => {
  it('refuses a code longer than 40 characters with 422 and stores nothing', async () => {
    const headers = { host: 'cosmos.localhost', 'content-type': 'application/json' };
    const login = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      headers,
      payload: { username: 'admin', password: PASSWORD },
    });
    const auth = { ...headers, authorization: `Bearer ${login.json().token as string}` };
    const long = 'x'.repeat(41);
    const reply = await app.inject({
      method: 'PUT',
      url: `/api/v1/lists/wait_reason/${long}`,
      headers: auth,
      payload: { label: 'Too long' },
    });
    expect(reply.statusCode).toBe(422);
    expect(reply.json().error.field).toBe('code');
    const kept = await db.admin.query('SELECT 1 FROM list_item WHERE code = $1', [long]);
    expect(kept.rowCount).toBe(0);

    const fits = await app.inject({
      method: 'PUT',
      url: `/api/v1/lists/wait_reason/${'y'.repeat(40)}`,
      headers: auth,
      payload: { label: 'Just fits' },
    });
    expect(fits.statusCode).toBeLessThan(300);
  });
});
