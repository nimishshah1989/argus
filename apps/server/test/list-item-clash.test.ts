import { hash } from '@node-rs/argon2';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { startTestDb, type TestDb } from './harness.js';

// The fuzzer (ADR 0255) saved a list entry whose code another entry used in another letter case: the list's
// trigger refused it with 23505 and the route answered 500. A clash is the caller's mistake: 409, naming the field.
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

describe('saving a list entry', () => {
  it('answers 409 when another entry already uses the code in another letter case', async () => {
    const headers = { host: 'cosmos.localhost', 'content-type': 'application/json' };
    const login = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      headers,
      payload: { username: 'admin', password: PASSWORD },
    });
    const auth = { ...headers, authorization: `Bearer ${login.json().token as string}` };
    const clash = await app.inject({
      method: 'PUT',
      url: '/api/v1/lists/wait_reason/SPARE',
      headers: auth,
      payload: { label: 'Spare again' },
    });
    expect(clash.statusCode).toBe(409);
    expect(clash.json()).toMatchObject({ error: { code: 'conflict', field: 'aliases' } });
    const fine = await app.inject({
      method: 'PUT',
      url: '/api/v1/lists/wait_reason/spare',
      headers: auth,
      payload: { label: 'Waiting for a spare' },
    });
    expect(fine.statusCode).toBe(200);
  });
});
