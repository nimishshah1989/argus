import { hash } from '@node-rs/argon2';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { SearchReply } from '@uptimo/shared';
import { buildApp } from '../src/app.js';
import { withTenant } from '../src/kernel/index.js';
import { listSpares } from '../src/modules/spares/repo.js';
import { startTestDb, type TestDb } from './harness.js';

// ADR 0353 (29 Dec 2026, Nimish: "someone has to write VC-10; VC10 does not identify"): every search forgives how a
// code is typed, the order of words and a small typing mistake, and puts the exact code first.
const TENANT = '8b000000-0000-0000-0000-000000000001';
const HOST = 'forgive.localhost';
const PASSWORD = 'correct-horse-battery';

type App = Awaited<ReturnType<typeof buildApp>>;
let db: TestDb;
let app: App;
let token = '';

const search = async (q: string): Promise<SearchReply> => {
  const res = await app.inject({
    method: 'GET',
    url: `/api/v1/search?q=${encodeURIComponent(q)}`,
    headers: { host: HOST, authorization: `Bearer ${token}` },
  });
  expect(res.statusCode, res.body).toBe(200);
  return res.json() as SearchReply;
};
const codes = async (q: string) => (await search(q)).machines.map((m) => m.code);

describe('machines', () => {
  it('VC10, vc 10, VC-010 and vc-10 all find VC-10 first', async () => {
    for (const q of ['VC10', 'vc 10', 'VC-010', 'vc-10'])
      expect((await codes(q))[0], q).toBe('VC-10');
  });
  it('the code that is the text comes before the codes that start with it', async () => {
    expect(await codes('vc1')).toEqual(['VC-01', 'VC-10', 'VC-11']);
  });
  it('never guesses at a number', async () => {
    expect(await codes('vc12')).toEqual([]);
  });
  it('finds words in any order and forgives a typing mistake', async () => {
    expect(await codes('press hydraulic')).toEqual(['HP-02']);
    expect(await codes('hydrolic')).toEqual(['HP-02']);
    expect(await codes('mazk')).toEqual(['VC-10']);
  });
});

describe('tickets', () => {
  it('finds a number however it is typed', async () => {
    for (const q of ['bd41', 'BD 041', 'bd-0041'])
      expect((await search(q)).tickets.map((t) => t.ref)[0], q).toBe('BD-0041');
  });
  it('finds problem words in any order', async () => {
    expect((await search('rotating spindle')).tickets.map((t) => t.ref)).toEqual(['BD-0041']);
  });
});

describe('people', () => {
  it('finds a name in any order and with a typing mistake', async () => {
    expect((await search('patel ramesh')).people.map((p) => p.name)).toEqual(['Ramesh Patel']);
    expect((await search('ramesj')).people.map((p) => p.name)).toEqual(['Ramesh Patel']);
  });
});

describe('spares', () => {
  const spares = (q: string) =>
    withTenant(db.app, TENANT, (tx) => listSpares(tx, { q, filter: 'all', limit: 20 })).then(
      (rows) => rows.map((row) => row.code),
    );
  it('finds a code without its dash and names in any order', async () => {
    expect(await spares('brg6205')).toEqual(['BRG-6205']);
    expect(await spares('seal oil')).toEqual(['SL-40']);
    expect(await spares('6205 bearing')).toEqual(['BRG-6205']);
  });
});

beforeAll(async () => {
  db = await startTestDb();
  const admin = db.admin;
  await admin.query("INSERT INTO tenant (id, slug, name) VALUES ($1, 'forgive', 'Forgive')", [
    TENANT,
  ]);
  const machine = async (code: string, make: string, model: string) =>
    (
      await admin.query(
        "INSERT INTO machine (tenant_id, code, make, model, category, cell, status) VALUES ($1, $2, $3, $4, 'VMC', 'Cell 1', 'active') RETURNING id",
        [TENANT, code, make, model],
      )
    ).rows[0].id as string;
  await machine('VC-11', 'BFW', 'Agni');
  const vc1 = await machine('VC-01', 'BFW', 'Gaurav');
  await machine('VC-10', 'Mazak', 'Nexus');
  await machine('HP-02', 'Ajax', 'Hydraulic press');
  await admin.query(
    "INSERT INTO ticket (tenant_id, ref, kind, status, problem, machine_id, reported_at, severity) VALUES ($1, 'BD-0041', 'stopped', 'open', 'Spindle not rotating', $2, now(), 'S3')",
    [TENANT, vc1],
  );
  await admin.query(
    "INSERT INTO spare (tenant_id, code, name) VALUES ($1, 'BRG-6205', 'Ball bearing 6205'), ($1, 'SL-40', 'Oil seal 40 mm')",
    [TENANT],
  );
  const person = (
    await admin.query(
      "INSERT INTO person (tenant_id, name, title, team, active, pending) VALUES ($1, 'Ramesh Patel', 'Fitter', 'maintenance', true, false) RETURNING id",
      [TENANT],
    )
  ).rows[0].id as string;
  const passwordHash = await hash(PASSWORD, {
    algorithm: 2,
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1,
  });
  await admin.query(
    "INSERT INTO login (tenant_id, person_id, username, password_hash, role, shared) VALUES ($1, $2, 'u-head', $3, 'head', false)",
    [TENANT, person, passwordHash],
  );
  app = await buildApp({ pool: db.app, logger: false, rateLimitMax: 100000 });
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    headers: { host: HOST, 'content-type': 'application/json' },
    payload: { username: 'u-head', password: PASSWORD },
  });
  expect(res.statusCode, res.body).toBe(200);
  token = res.json().token as string;
}, 120_000);

afterAll(async () => {
  await app.close();
  await db.stop();
});
