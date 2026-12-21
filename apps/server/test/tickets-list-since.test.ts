import { hash } from '@node-rs/argon2';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { startTestDb, type TestDb } from './harness.js';

// `GET /tickets?since=`: the desk's 30-day closed list reads only its window, not years of closed history.
const TENANT = '11000000-0000-0000-0000-000000000001';
const PERSON = '11000000-0000-0000-0000-000000000002';
const LOGIN = '11000000-0000-0000-0000-000000000003';
const PASSWORD = 'correct-horse-battery';

type App = Awaited<ReturnType<typeof buildApp>>;
let db: TestDb;
let app: App;
let token = '';

const ticket = (n: number) => `12000000-0000-0000-0000-${String(n).padStart(12, '0')}`;

beforeAll(async () => {
  db = await startTestDb();
  const admin = db.admin;
  const passwordHash = await hash(PASSWORD, {
    algorithm: 2,
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1,
  });
  await admin.query("INSERT INTO tenant (id, slug, name) VALUES ($1, 'cosmos', 'Cosmos')", [
    TENANT,
  ]);
  await admin.query(
    "INSERT INTO person (id, tenant_id, name, team, title) VALUES ($1, $2, 'Asha', 'maintenance', 'Technician')",
    [PERSON, TENANT],
  );
  await admin.query(
    "INSERT INTO login (id, tenant_id, person_id, username, password_hash, role, shared) VALUES ($1, $2, $3, 'asha', $4, 'technician', false)",
    [LOGIN, TENANT, PERSON, passwordHash],
  );
  // Every row was touched by the same import (one updated_at), as on a plant whose history was loaded at once.
  const rows: [number, string, string, string | null, string | null][] = [
    // n, status, reported, closed, cancelled
    [1, 'closed', '2026-06-01T08:00:00Z', '2026-06-01T10:00:00Z', null], // long ago
    [2, 'closed', '2026-12-10T08:00:00Z', '2026-12-10T09:00:00Z', null], // in the window
    [3, 'closed', '2026-10-01T08:00:00Z', '2026-12-05T09:00:00Z', null], // raised long ago, closed in it
    [4, 'cancelled', '2026-12-12T08:00:00Z', null, '2026-12-12T08:30:00Z'], // cancelled in it
    [5, 'cancelled', '2026-12-12T08:00:00Z', null, '2026-11-01T08:30:00Z'], // cancelled before it
    [6, 'waiting', '2026-09-01T08:00:00Z', null, null], // still going, raised long ago
  ];
  for (const [n, status, reported, closed, cancelled] of rows) {
    await admin.query(
      `INSERT INTO ticket (id, tenant_id, ref, kind, status, problem, reported_at, closed_at, cancelled_at, updated_at, severity)
       VALUES ($1, $2, $3, 'support', $4, 'Problem', $5, $6, $7, '2026-12-20T00:00:00Z', 'S4')`,
      [ticket(n), TENANT, `SINCE-${n}`, status, reported, closed, cancelled],
    );
  }
  app = await buildApp({ pool: db.app, logger: false });
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    headers: { host: 'cosmos.localhost', 'content-type': 'application/json' },
    payload: { username: 'asha', password: PASSWORD },
  });
  expect(res.statusCode).toBe(200);
  token = res.json().token as string;
}, 120_000);

afterAll(async () => {
  await app?.close();
  await db?.stop();
});

const refs = async (query: string): Promise<string[]> => {
  const res = await app.inject({
    method: 'GET',
    url: `/api/v1/tickets?${query}`,
    headers: { host: 'cosmos.localhost', authorization: `Bearer ${token}` },
  });
  expect(res.statusCode).toBe(200);
  return (res.json().items as { ref: string }[]).map((item) => item.ref).sort();
};

describe('ticket list since', () => {
  it('keeps tickets still going and those closed or cancelled in the window', async () => {
    expect(await refs('status=closed,cancelled&since=2026-12-01T00:00:00.000Z')).toEqual([
      'SINCE-2',
      'SINCE-3',
      'SINCE-4',
    ]);
    expect(await refs('status=waiting,closed&since=2026-12-01T00:00:00.000Z')).toEqual([
      'SINCE-2',
      'SINCE-3',
      'SINCE-6',
    ]);
  });

  it('without since, the whole history is listed as before', async () => {
    expect(await refs('status=closed,cancelled')).toHaveLength(5);
    expect(await refs('')).toHaveLength(6);
  });

  it('refuses a since that is not an instant', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/tickets?since=last-month',
      headers: { host: 'cosmos.localhost', authorization: `Bearer ${token}` },
    });
    expect(res.statusCode).toBe(422);
  });
});
