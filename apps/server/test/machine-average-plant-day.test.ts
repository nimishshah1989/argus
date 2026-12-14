import { randomUUID } from 'node:crypto';
import { hash } from '@node-rs/argon2';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import { startTestDb, type TestDb } from './harness.js';

/**
 * A breakdown report carries the plant's calendar date. The machine average once cut its window by the UTC date, so
 * between midnight and 05:30 in India (18:30 to 24:00 UTC) the day's own breakdowns fell outside it. This pins the
 * clock inside that gap, so the rule is checked whatever hour the suite runs.
 */
const TENANT = '36000000-0000-4000-8000-00000000000a';
const MACHINE = '36000000-0000-4000-8000-000000000101';
const [REPORTER, LEAD, SUPER] = [1, 2, 3].map((n) => `36000000-0000-4000-8000-00000000030${n}`);
const PASSWORD = 'correct-horse-battery';
const HOST = 'mapd.localhost';

type App = Awaited<ReturnType<typeof buildApp>>;
let db: TestDb;
let app: App;
const tokens: Record<string, string> = {};

function send(method: 'GET' | 'POST', url: string, token: string, payload?: object) {
  return app.inject({
    method,
    url,
    headers: {
      host: HOST,
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      'idempotency-key': randomUUID(),
    },
    ...(payload ? { payload } : {}),
  });
}

beforeAll(async () => {
  db = await startTestDb();
  const admin = db.admin;
  const passwordHash = await hash(PASSWORD, {
    algorithm: 2,
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1,
  });
  await admin.query(
    "INSERT INTO tenant (id, slug, name, time_zone) VALUES ($1, 'mapd', 'Plant day', 'Asia/Kolkata')",
    [TENANT],
  );
  await admin.query(
    "INSERT INTO machine (id, tenant_id, code, criticality, cell) VALUES ($1, $2, 'VC-PD', 'A', 'C1')",
    [MACHINE, TENANT],
  );
  await admin.query(
    `INSERT INTO person (id, tenant_id, name, team) VALUES
      ($2, $1, 'Rina', 'production'), ($3, $1, 'Lal', 'maintenance'), ($4, $1, 'Sana', 'maintenance')`,
    [TENANT, REPORTER, LEAD, SUPER],
  );
  await admin.query(
    `INSERT INTO login (tenant_id, person_id, username, password_hash, role, shared, cell) VALUES
      ($1, $2, 'rina', $5, 'operator', false, 'C1'), ($1, $3, 'lal', $5, 'technician', false, NULL),
      ($1, $4, 'sana', $5, 'supervisor', false, NULL)`,
    [TENANT, REPORTER, LEAD, SUPER, passwordHash],
  );
  await admin.query(
    "INSERT INTO ref_counter (tenant_id, prefix, next_value) VALUES ($1, 'BD', 1)",
    [TENANT],
  );
  await admin.query(
    `INSERT INTO sla_policy (tenant_id, severity, ack_minutes, restore_minutes, handback_minutes) VALUES
      ($1, 'S1', 60, 240, 60), ($1, 'S2', 90, 360, 60), ($1, 'S3', 120, 480, 60), ($1, 'S4', 180, 720, 60)`,
    [TENANT],
  );
  app = await buildApp({ pool: db.app, logger: false, rateLimitMax: 100000 });
  for (const username of ['rina', 'lal', 'sana']) {
    const res = await send('POST', '/api/v1/auth/login', '', { username, password: PASSWORD });
    expect(res.statusCode, username).toBe(200);
    tokens[username] = res.json().token as string;
  }
}, 120_000);

afterAll(async () => {
  vi.useRealTimers();
  await app.close();
  await db.stop();
});

/** The next 18:35 UTC, which is 00:05 in India: a new plant day, the old UTC day. */
function nextPlantEarlyMorning(): number {
  const at = new Date();
  at.setUTCHours(18, 35, 0, 0);
  return at.getTime() > Date.now() ? at.getTime() : at.getTime() + 24 * 60 * 60_000;
}

async function raise(): Promise<string> {
  const raised = await send('POST', '/api/v1/tickets', tokens.rina!, {
    machineId: MACHINE,
    problem: 'Spindle stops',
  });
  expect(raised.statusCode, raised.body).toBe(201);
  return raised.json().ticket.id as string;
}

describe('a machine’s average downtime just after the plant’s midnight', () => {
  it('counts a breakdown closed minutes earlier on the same plant day', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: nextPlantEarlyMorning() });
    const first = await raise();
    const work = (action: string, extra: object = {}) =>
      send('POST', `/api/v1/tickets/${first}/${action}`, tokens.lal!, { personId: LEAD, ...extra });
    expect((await work('start')).statusCode).toBe(200);
    const close = await work('close', {
      kind: 'report',
      report: { correctiveAction: 'Fixed', failureComponent: 'E' },
    });
    expect(close.statusCode, close.body).toBe(200);

    const plantDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(
      new Date(),
    );
    const utcDay = new Date().toISOString().slice(0, 10);
    expect(plantDay).not.toBe(utcDay);
    const stored = await db.admin.query(
      'SELECT date::text AS day FROM breakdown_report WHERE tenant_id = $1 AND ticket_id = $2',
      [TENANT, first],
    );
    expect(stored.rows.map((row) => row.day)).toEqual([plantDay]);

    const next = await raise();
    const detail = (await send('GET', `/api/v1/tickets/${next}`, tokens.sana!)).json();
    expect(detail.machineAverage).toEqual({ downtimeMin: expect.any(Number), breakdowns: 1 });
  });
});
