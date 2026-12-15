import { hash } from '@node-rs/argon2';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { DASHBOARDS_PER_PERSON, dashboardsReplySchema } from '@uptimo/shared';
import { buildApp } from '../src/app.js';
import { startTestDb, type TestDb } from './harness.js';

/**
 * Two saves of one person at the same moment (ADR 0121): the limit of dashboards per person holds, exactly one
 * dashboard opens first, and nobody gets a server error.
 */
type App = Awaited<ReturnType<typeof buildApp>>;

const PASSWORD = 'correct-horse-battery';
const PLANT = '10000000-0000-0000-0000-000000000001';
const PERSON = '10000000-0000-0000-0000-000000000020';

let db: TestDb;
let app: App;
let token = '';

const call = (method: 'GET' | 'POST', payload?: object) =>
  app.inject({
    method,
    url: '/api/v1/dashboards',
    headers: {
      host: 'cosmos.localhost',
      authorization: `Bearer ${token}`,
      ...(payload ? { 'content-type': 'application/json' } : {}),
    },
    ...(payload ? { payload } : {}),
  });

beforeAll(async () => {
  db = await startTestDb();
  const passwordHash = await hash(PASSWORD, {
    algorithm: 2,
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1,
  });
  await db.admin.query(
    "INSERT INTO tenant (id, slug, name, time_zone) VALUES ($1, 'cosmos', 'Cosmos', 'Asia/Kolkata')",
    [PLANT],
  );
  await db.admin.query(
    "INSERT INTO person (id, tenant_id, name, team) VALUES ($1, $2, 'Person head', 'maintenance')",
    [PERSON, PLANT],
  );
  await db.admin.query(
    "INSERT INTO login (tenant_id, person_id, username, password_hash, role, shared) VALUES ($1, $2, 'head', $3, 'head', false)",
    [PLANT, PERSON, passwordHash],
  );
  app = await buildApp({ pool: db.app, logger: false, rateLimitMax: 100000 });
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    headers: { host: 'cosmos.localhost', 'content-type': 'application/json' },
    payload: { username: 'head', password: PASSWORD },
  });
  expect(res.statusCode, res.body).toBe(200);
  token = res.json().token as string;
}, 240_000);

afterAll(async () => {
  await app?.close();
  await db?.stop();
});

it('many creates at once: the limit holds, one opens first, no server error', async () => {
  const tries = Array.from({ length: DASHBOARDS_PER_PERSON + 6 }, (_, n) =>
    call('POST', { name: `Dashboard ${n}`, items: [], isDefault: true }),
  );
  const codes = (await Promise.all(tries)).map((res) => res.statusCode);
  expect(codes.filter((code) => code >= 500)).toEqual([]);
  expect(codes.filter((code) => code === 201 || code === 200)).toHaveLength(DASHBOARDS_PER_PERSON);
  expect(codes.filter((code) => code === 409)).toHaveLength(6);

  const mine = dashboardsReplySchema.parse((await call('GET')).json()).mine;
  expect(mine).toHaveLength(DASHBOARDS_PER_PERSON);
  expect(mine.filter((each) => each.isDefault)).toHaveLength(1);
});
