// ADR 0332 (tester, 24 Dec): a field the person did not touch is no check. Changing only one field sends the
// codes as shown, but only that field counts when the reader learns or its accuracy is measured. A report sent
// without the list (before 24 Dec) still counts every field. Every sentence is invented.
import { hash } from '@node-rs/argon2';
import type { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { startTestDb, type TestDb } from './harness.js';

const PLANT = '45000000-0000-0000-0000-000000000001';
const OTHER = '45000000-0000-0000-0000-000000000002';
const ASHA = '45000000-0000-0000-0000-000000000011';
const RAVI = '45000000-0000-0000-0000-000000000012';
const MEERA = '45000000-0000-0000-0000-000000000013';
const PASSWORD = 'correct-horse-battery';
const HOST = 'cosmos.localhost';
const MACHINE = '45000000-0000-0000-0001-000000000001';

type App = Awaited<ReturnType<typeof buildApp>>;
let db: TestDb;
let admin: Pool;
let app: App;
const tokens: Record<string, string> = {};
let keyCounter = 0;

function call(method: 'GET' | 'POST', url: string, who: string, payload?: unknown) {
  keyCounter += 1;
  return app.inject({
    method,
    url,
    headers: {
      host: HOST,
      'content-type': 'application/json',
      authorization: `Bearer ${tokens[who]}`,
      'idempotency-key': `checked-${keyCounter}`,
    },
    ...(payload === undefined ? {} : { payload: payload as object }),
  });
}

async function person(id: string, name: string, username: string, role: string) {
  const passwordHash = await hash(PASSWORD, {
    algorithm: 2,
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1,
  });
  await admin.query(
    "INSERT INTO person (id, tenant_id, name, team, title) VALUES ($1, $2, $3, 'maintenance', 'Technician')",
    [id, PLANT, name],
  );
  await admin.query(
    'INSERT INTO login (tenant_id, person_id, username, password_hash, role, shared) VALUES ($1, $2, $3, $4, $5, $6)',
    [PLANT, id, username, passwordHash, role, false],
  );
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    headers: { host: HOST, 'content-type': 'application/json' },
    payload: { username, password: PASSWORD },
  });
  tokens[username] = res.json().token as string;
}

/** A technician raises and closes one breakdown, with or without their own codes. */
async function close(
  who: string,
  personId: string,
  problem: string,
  codes?: Record<string, unknown>,
) {
  const raised = await call('POST', '/api/v1/tickets', who, {
    machineId: MACHINE,
    problem,
    startNow: true,
  });
  expect(raised.statusCode, raised.body).toBe(201);
  const id = raised.json().ticket.id as string;
  const closed = await call('POST', `/api/v1/tickets/${id}/close`, who, {
    personId,
    kind: 'report',
    report: {
      problem,
      correctiveAction: 'Rewired it',
      failureComponent: 'M',
      ...(codes ? { codes } : {}),
    },
  });
  expect(closed.statusCode, closed.body).toBe(200);
  return id;
}

beforeAll(async () => {
  db = await startTestDb();
  admin = db.admin;
  for (const [id, slug] of [
    [PLANT, 'cosmos'],
    [OTHER, 'other'],
  ] as const)
    await admin.query('INSERT INTO tenant (id, slug, name) VALUES ($1, $2, $2)', [id, slug]);
  const segment = '45000000-0000-0000-0002-000000000001';
  await admin.query(
    "INSERT INTO segment (id, tenant_id, code, name, sort) VALUES ($1, $2, 'CNC', 'CNC', 0)",
    [segment, PLANT],
  );
  await admin.query(
    "INSERT INTO machine (id, tenant_id, code, segment_id, category, cell, criticality) VALUES ($1, $2, 'VC-1', $3, 'VMC', 'Cell-1', 'B')",
    [MACHINE, PLANT, segment],
  );
  await admin.query(
    "INSERT INTO list_item (tenant_id, list, code, label) VALUES ($1, 'failure_code', 'M', 'Mechanical')",
    [PLANT],
  );
  app = await buildApp({ pool: db.app, logger: false, rateLimitMax: 100000 });
  await person(ASHA, 'Asha', 'asha', 'technician');
  await person(RAVI, 'Ravi', 'ravi', 'technician');
  await person(MEERA, 'Meera', 'meera', 'admin');
}, 180_000);

afterAll(async () => {
  await app.close();
  await db.stop();
});

describe('only the fields a person looked at count', () => {
  it('stores which fields were checked beside what the app suggested', async () => {
    const id = await close('asha', ASHA, 'Hand wheel not responding', {
      system: 'CNC',
      part: 'ENCODER',
      fault: 'NOWORK',
      checked: ['part'],
    });
    const row = await admin.query(
      'SELECT code_part, code_source, code_suggested FROM breakdown_report WHERE ticket_id = $1',
      [id],
    );
    expect(row.rows[0]).toMatchObject({ code_part: 'ENCODER', code_source: 'person' });
    expect(row.rows[0].code_suggested.checked).toEqual(['part']);
  });

  it('the untouched fields are left out of the accuracy table', async () => {
    const learning = await call('GET', '/api/v1/fault-codes/learning', 'meera');
    expect(learning.statusCode, learning.body).toBe(200);
    const kinds = learning.json().accuracy.map((row: { kind: string }) => row.kind);
    expect(kinds).toEqual(['part']);
  });

  it('a report without the list counts every field, as before', async () => {
    await close('ravi', RAVI, 'Hand wheel dead', {
      system: 'CNC',
      part: 'ENCODER',
      fault: 'NOWORK',
    });
    const learning = await call('GET', '/api/v1/fault-codes/learning', 'meera');
    const rows = learning.json().accuracy as {
      kind: string;
      agreed: number;
      corrected: number;
      missed: number;
    }[];
    const total = (kind: string) =>
      rows
        .filter((row) => row.kind === kind)
        .reduce((sum, row) => sum + row.agreed + row.corrected + row.missed, 0);
    expect(total('part')).toBe(2);
    expect(total('system')).toBe(1);
  });

  it('refuses a field that is not on the card', async () => {
    const raised = await call('POST', '/api/v1/tickets', 'asha', {
      machineId: MACHINE,
      problem: 'Door stuck',
      startNow: true,
    });
    const id = raised.json().ticket.id as string;
    const closed = await call('POST', `/api/v1/tickets/${id}/close`, 'asha', {
      personId: ASHA,
      kind: 'report',
      report: {
        problem: 'Door stuck',
        correctiveAction: 'Oiled it',
        failureComponent: 'M',
        codes: { system: 'DOOR', checked: ['action'] },
      },
    });
    expect(closed.statusCode).toBe(422);
  });
});
