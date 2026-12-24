// ADR 0331: the reader learns only through drafts. Three corrections from two people make a draft, tested on the
// checks already made; only a named person who may change the lists approves it; an approved word reads as its code
// on the next close, and a decided draft is never offered again. Every sentence is invented.
import { hash } from '@node-rs/argon2';
import type { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { startTestDb, type TestDb } from './harness.js';

const PLANT = '44000000-0000-0000-0000-000000000001';
const OTHER = '44000000-0000-0000-0000-000000000002';
const ASHA = '44000000-0000-0000-0000-000000000011';
const RAVI = '44000000-0000-0000-0000-000000000012';
const MEERA = '44000000-0000-0000-0000-000000000013';
const PASSWORD = 'correct-horse-battery';
const HOST = 'cosmos.localhost';
const MACHINE = '44000000-0000-0000-0001-000000000001';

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
      'idempotency-key': `learn-${keyCounter}`,
    },
    ...(payload === undefined ? {} : { payload: payload as object }),
  });
}

async function person(id: string, name: string, username: string, role: string, shared = false) {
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
    [PLANT, id, username, passwordHash, role, shared],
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
  codes?: Record<string, string>,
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
  const segment = '44000000-0000-0000-0002-000000000001';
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

describe('learning from checks', () => {
  it('two corrections make no draft; the third, from a second person, does', async () => {
    await close('asha', ASHA, 'Hand wheel not responding', { part: 'ENCODER' });
    await close('asha', ASHA, 'Hand wheel not responding again', { part: 'ENCODER' });
    let learning = await call('GET', '/api/v1/fault-codes/learning', 'meera');
    expect(learning.statusCode, learning.body).toBe(200);
    expect(learning.json().drafts).toEqual([]);
    await close('ravi', RAVI, 'Hand wheel dead', { part: 'ENCODER' });
    learning = await call('GET', '/api/v1/fault-codes/learning', 'meera');
    const body = learning.json();
    expect(body.checks).toBe(3);
    expect(body.canDecide).toBe(true);
    expect(body.drafts).toContainEqual({
      kind: 'part',
      word: 'hand wheel',
      code: 'ENCODER',
      corrections: 3,
      people: 2,
      share: 1,
      replay: { fixes: 3, breaks: 0, checked: 3 },
    });
    const month = body.accuracy.find((row: { kind: string }) => row.kind === 'part');
    expect(month).toMatchObject({ agreed: 0, rightFirstTime: 0 });
    expect(month.corrected + month.missed).toBe(3);
  });

  it('a technician may not see or decide; only a named person who may change the lists decides', async () => {
    expect((await call('GET', '/api/v1/fault-codes/learning', 'asha')).statusCode).toBe(403);
    const refused = await call('POST', '/api/v1/fault-codes/rules', 'asha', {
      kind: 'part',
      word: 'hand wheel',
      code: 'ENCODER',
      decision: 'approved',
    });
    expect(refused.statusCode).toBe(403);
  });

  it('refuses a word the checks do not support, whatever the body says', async () => {
    const res = await call('POST', '/api/v1/fault-codes/rules', 'meera', {
      kind: 'part',
      word: 'spindle',
      code: 'ENCODER',
      decision: 'approved',
    });
    expect(res.statusCode).toBe(409);
  });

  it('an approved word is stored with who and the figures, then read as its code on the next close', async () => {
    const approved = await call('POST', '/api/v1/fault-codes/rules', 'meera', {
      kind: 'part',
      word: 'hand wheel',
      code: 'ENCODER',
      decision: 'approved',
    });
    expect(approved.statusCode, approved.body).toBe(201);
    expect(approved.json()).toMatchObject({
      decision: 'approved',
      decidedBy: MEERA,
      corrections: 3,
      people: 2,
      replay: { fixes: 3, breaks: 0, checked: 3 },
    });
    const again = await call('POST', '/api/v1/fault-codes/rules', 'meera', {
      kind: 'part',
      word: 'hand wheel',
      code: 'ENCODER',
      decision: 'rejected',
    });
    expect(again.statusCode).toBe(409);
    const rules = await call('GET', '/api/v1/fault-codes/rules', 'asha');
    expect(rules.json()).toEqual({
      rules: [{ kind: 'part', word: 'hand wheel', code: 'ENCODER' }],
    });
    const id = await close('asha', ASHA, 'Hand wheel stuck');
    const row = await admin.query(
      'SELECT code_part, code_source FROM breakdown_report WHERE ticket_id = $1',
      [id],
    );
    expect(row.rows[0]).toEqual({ code_part: 'ENCODER', code_source: 'read' });
    const learning = (await call('GET', '/api/v1/fault-codes/learning', 'meera')).json();
    expect(learning.drafts.some((d: { word: string }) => d.word === 'hand wheel')).toBe(false);
    expect(learning.decisions).toHaveLength(1);
  });

  it('a rejected draft is never offered again', async () => {
    const before = (await call('GET', '/api/v1/fault-codes/learning', 'meera')).json();
    const draft = before.drafts[0];
    expect(draft).toBeDefined();
    const res = await call('POST', '/api/v1/fault-codes/rules', 'meera', {
      kind: draft.kind,
      word: draft.word,
      code: draft.code,
      decision: 'rejected',
    });
    expect(res.statusCode, res.body).toBe(201);
    const after = (await call('GET', '/api/v1/fault-codes/learning', 'meera')).json();
    expect(
      after.drafts.some(
        (d: { word: string; code: string }) => d.word === draft.word && d.code === draft.code,
      ),
    ).toBe(false);
  });

  it("keeps every plant's words to itself", async () => {
    const rows = await admin.query(
      'SELECT count(*)::int AS n FROM fault_code_rule WHERE tenant_id = $1',
      [OTHER],
    );
    expect(rows.rows[0].n).toBe(0);
  });
});
