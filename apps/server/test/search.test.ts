import { randomUUID } from 'node:crypto';
import { hash } from '@node-rs/argon2';
import type { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { SearchReply } from '@uptimo/shared';
import { buildApp } from '../src/app.js';
import { startTestDb, type TestDb } from './harness.js';

// The header search (thread T1, 14 Dec 2026): one read over the caller's own plant that finds a machine by its code
// (typed with or without the dash), a ticket by its number or its problem text, and a person by name. The role decides
// which groups are searched; another plant's rows are never found.
const TENANT = '8a000000-0000-0000-0000-000000000001';
const OTHER = '8a000000-0000-0000-0000-000000000002';
const PASSWORD = 'correct-horse-battery';
const HOST = 'search.localhost';

type App = Awaited<ReturnType<typeof buildApp>>;
let db: TestDb;
let admin: Pool;
let app: App;
const tokens: Record<string, string> = {};
const machines: Record<string, string> = {};

const get = (url: string, token: string | null) =>
  app.inject({
    method: 'GET',
    url,
    headers: { host: HOST, ...(token ? { authorization: `Bearer ${token}` } : {}) },
  });

const search = async (q: string, role = 'head', extra = ''): Promise<SearchReply> => {
  const res = await get(`/api/v1/search?q=${encodeURIComponent(q)}${extra}`, tokens[role]!);
  expect(res.statusCode, res.body).toBe(200);
  return res.json() as SearchReply;
};

describe('finding a machine', () => {
  it('finds it by its code, typed with or without the dash, in any case', async () => {
    for (const q of ['VC-32', 'vc32', 'vc 32', 'Vc-32']) {
      expect((await search(q)).machines[0]?.code, q).toBe('VC-32');
    }
  });

  it('finds it by its number alone, the exact code first, then codes that start with the text', async () => {
    expect((await search('32')).machines.map((m) => m.code)).toEqual(['VC-32', 'VC-320']);
    expect((await search('hmc')).machines.map((m) => m.code)).toEqual(['HMC-01', 'HMC-02']);
  });

  it('lists codes as a person counts them: VC-2 before VC-10', async () => {
    expect((await search('vc-', 'head', '&limit=3')).machines.map((m) => m.code)).toEqual([
      'VC-2',
      'VC-10',
      'VC-32',
    ]);
  });

  it('finds it by make, model, category or cell', async () => {
    expect((await search('mazak')).machines.map((m) => m.code)).toEqual(['HMC-01', 'HMC-02']);
    expect((await search('nexus 5000')).machines.map((m) => m.code)).toEqual(['HMC-02']);
    expect((await search('cell 4')).machines.map((m) => m.code)).toEqual(['VC-32']);
  });

  it('says what is open on it and how often it broke down, and keeps a scrapped machine findable', async () => {
    const [hit] = (await search('VC-32')).machines;
    expect(hit).toMatchObject({
      id: machines['VC-32'],
      make: 'BFW',
      model: 'Gaurav',
      category: 'VMC',
      cell: 'Cell 4',
      status: 'active',
      openTickets: 1,
      breakdowns: 2,
    });
    const [scrapped] = (await search('VC-320')).machines;
    expect(scrapped).toMatchObject({ status: 'scrapped', openTickets: 0, breakdowns: 0 });
  });

  it('treats % and _ as text, never as a pattern', async () => {
    expect((await search('%')).machines).toEqual([]);
    expect((await search('_')).machines).toEqual([]);
  });
});

describe('finding a ticket', () => {
  it('finds it by its number, typed in full or as its digits, and names its machine', async () => {
    for (const q of ['BD-0041', 'bd0041', '0041']) {
      const [hit] = (await search(q)).tickets;
      expect(hit, q).toMatchObject({
        ref: 'BD-0041',
        kind: 'stopped',
        status: 'open',
        problem: 'Spindle not rotating',
        machineCode: 'VC-32',
      });
    }
  });

  it('finds it by its problem text, newest first', async () => {
    expect((await search('spindle')).tickets.map((t) => t.ref)).toEqual(['BD-0041', 'BD-0007']);
  });

  it('never finds General Work while the plant has it switched off', async () => {
    expect((await search('sweep')).tickets.map((t) => t.ref)).toEqual(['GW-0003']);
    await admin.query(
      `INSERT INTO setting (tenant_id, key, value) VALUES ($1, 'features', '{"general": false}')`,
      [TENANT],
    );
    try {
      expect((await search('sweep')).tickets).toEqual([]);
      expect((await search('GW-0003')).tickets).toEqual([]);
    } finally {
      await admin.query("DELETE FROM setting WHERE tenant_id = $1 AND key = 'features'", [TENANT]);
    }
  });
});

describe('finding a person', () => {
  it('finds a person on the list by name or title, without a phone number', async () => {
    const hits = (await search('asha')).people;
    expect(hits).toEqual([
      { id: expect.any(String), name: 'Asha Fitter', title: 'Fitter', team: 'maintenance' },
    ]);
    expect((await search('electrician')).people.map((p) => p.name)).toEqual(['Ravi Wireman']);
  });

  it('never finds a person who is switched off, pending, or erased', async () => {
    for (const q of ['Gone', 'Pending', 'Former']) expect((await search(q)).people, q).toEqual([]);
  });
});

describe('who may search for what', () => {
  it.each(['operator', 'technician'])(
    '%s finds machines and tickets, never people',
    async (role) => {
      const found = await search('a', role);
      expect(found.scopes).toEqual({ machines: true, tickets: true, people: false });
      expect(found.machines.length).toBeGreaterThan(0);
      expect(found.people).toEqual([]);
      expect((await search('spindle', role)).tickets.length).toBe(2);
    },
  );

  it.each(['supervisor', 'head', 'plant_head', 'admin'])('%s finds people too', async (role) => {
    const found = await search('asha', role);
    expect(found.scopes.people).toBe(true);
    expect(found.people.map((p) => p.name)).toEqual(['Asha Fitter']);
  });

  it('the TV board finds nothing', async () => {
    const found = await search('a', 'board');
    expect(found.scopes).toEqual({ machines: false, tickets: false, people: false });
    expect([found.machines, found.tickets, found.people]).toEqual([[], [], []]);
  });

  it('nobody finds another plant’s machines, tickets or people', async () => {
    for (const q of ['ZZ-99', 'Elsewhere', 'BD-9999', 'coolant leak']) {
      const found = await search(q, 'admin');
      expect([found.machines, found.tickets, found.people], q).toEqual([[], [], []]);
    }
  });

  it('asks for a sign-in', async () => {
    expect((await get('/api/v1/search?q=vc', null)).statusCode).toBe(401);
  });
});

describe('what may be asked', () => {
  it('refuses an empty or over-long search and a limit out of range, naming the field', async () => {
    for (const [query, field] of [
      ['', 'q'],
      ['?q=', 'q'],
      ['?q=%20%20', 'q'],
      [`?q=${'x'.repeat(81)}`, 'q'],
      ['?q=vc&limit=0', 'limit'],
      ['?q=vc&limit=21', 'limit'],
    ] as const) {
      const res = await get(`/api/v1/search${query}`, tokens.head!);
      expect(res.statusCode, query).toBe(422);
      expect(res.json().error.field, query).toBe(field);
    }
  });

  it('returns at most `limit` of each group', async () => {
    const found = await search('a', 'head', '&limit=1');
    expect(found.machines.length).toBe(1);
    expect(found.people.length).toBe(1);
  });
});

beforeAll(async () => {
  db = await startTestDb();
  admin = db.admin;
  const passwordHash = await hash(PASSWORD, {
    algorithm: 2,
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1,
  });
  await admin.query(
    "INSERT INTO tenant (id, slug, name) VALUES ($1, 'search', 'Search'), ($2, 'elsewhere', 'Elsewhere')",
    [TENANT, OTHER],
  );
  const machine = async (
    code: string,
    is: { make: string; model: string; category: string; cell: string },
    more: { status?: string; tenant?: string } = {},
  ) => {
    machines[code] = randomUUID();
    await admin.query(
      'INSERT INTO machine (id, tenant_id, code, make, model, category, cell, status) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)',
      [
        machines[code],
        more.tenant ?? TENANT,
        code,
        is.make,
        is.model,
        is.category,
        is.cell,
        more.status ?? 'active',
      ],
    );
  };
  const vmc = (model: string, cell: string) => ({ make: 'BFW', model, category: 'VMC', cell });
  const hmc = (model: string) => ({ make: 'Mazak', model, category: 'HMC', cell: 'Cell 2' });
  await machine('VC-32', vmc('Gaurav', 'Cell 4'));
  await machine('VC-320', vmc('Agni', 'Cell 1'), { status: 'scrapped' });
  await machine('VC-10', vmc('Agni', 'Cell 1'));
  await machine('VC-2', vmc('Agni', 'Cell 1'));
  await machine('HMC-01', hmc('Nexus 4000'));
  await machine('HMC-02', hmc('Nexus 5000'));
  await machine(
    'ZZ-99',
    { make: 'Elsewhere', model: 'Other', category: 'VMC', cell: 'Cell 9' },
    { tenant: OTHER },
  );
  const ticket = (
    ref: string,
    is: { kind?: string; status: string; problem: string; on: string | null; day: string },
    tenant = TENANT,
  ) =>
    admin.query(
      "INSERT INTO ticket (tenant_id, ref, kind, status, problem, machine_id, reported_at, severity) VALUES ($1, $2, $3, $4, $5, $6, $7, 'S3')",
      [
        tenant,
        ref,
        is.kind ?? 'stopped',
        is.status,
        is.problem,
        is.on ? machines[is.on] : null,
        `${is.day}T06:00:00Z`,
      ],
    );
  const on32 = (status: string, problem: string, day: string) => ({
    status,
    problem,
    on: 'VC-32',
    day,
  });
  await ticket('BD-0007', on32('closed', 'Spindle noise at high speed', '2026-11-02'));
  await ticket('BD-0041', on32('open', 'Spindle not rotating', '2026-12-01'));
  await ticket('BD-0050', on32('cancelled', 'Raised by mistake', '2026-12-02'));
  await ticket('GW-0003', {
    kind: 'general',
    status: 'closed',
    problem: 'Sweep the yard',
    on: null,
    day: '2026-12-03',
  });
  await ticket(
    'BD-9999',
    { status: 'open', problem: 'Coolant leak', on: 'ZZ-99', day: '2026-12-04' },
    OTHER,
  );
  const person = async (
    name: string,
    title: string,
    more: { active?: boolean; pending?: boolean; tenant?: string; erased?: boolean } = {},
  ) => {
    const id = randomUUID();
    await admin.query(
      'INSERT INTO person (id, tenant_id, name, title, phone, team, active, pending, erasure_hash) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)',
      [
        id,
        more.tenant ?? TENANT,
        name,
        title,
        null,
        'maintenance',
        more.active ?? true,
        more.pending ?? false,
        more.erased ? 'e'.repeat(64) : null,
      ],
    );
    return id;
  };
  const asha = await person('Asha Fitter', 'Fitter');
  await person('Ravi Wireman', 'Electrician');
  await person('Gone Away', 'Fitter', { active: false });
  await person('Pending Import', 'Fitter', { pending: true });
  await person('Former staff', 'Fitter', { erased: true });
  await person('Elsewhere Person', 'Fitter', { tenant: OTHER });
  for (const role of ['operator', 'technician', 'supervisor', 'head', 'plant_head', 'admin']) {
    await admin.query(
      'INSERT INTO login (tenant_id, person_id, username, password_hash, role, shared) VALUES ($1, $2, $3, $4, $5, false)',
      [TENANT, asha, `u-${role}`, passwordHash, role],
    );
  }
  await admin.query(
    "INSERT INTO login (tenant_id, person_id, username, password_hash, role, shared) VALUES ($1, $3, 'u-board', $2, 'board', false)",
    [TENANT, passwordHash, asha],
  );
  app = await buildApp({ pool: db.app, logger: false, rateLimitMax: 100000 });
  for (const role of [
    'operator',
    'technician',
    'supervisor',
    'head',
    'plant_head',
    'admin',
    'board',
  ]) {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      headers: { host: HOST, 'content-type': 'application/json' },
      payload: { username: `u-${role}`, password: PASSWORD },
    });
    expect(res.statusCode, `${role}: ${res.body}`).toBe(200);
    tokens[role] = res.json().token as string;
  }
}, 120_000);

afterAll(async () => {
  await app.close();
  await db.stop();
});
