import { randomUUID } from 'node:crypto';
import { hash } from '@node-rs/argon2';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { startTestDb, type TestDb } from './harness.js';

/**
 * Photos on a breakdown (Bhaven's review row 83, ADR 0215): whoever works tickets adds them; anyone signed in to the
 * plant sees them; only photos go up; the same photo sent twice is kept once; another plant's ticket is a 404.
 */
const TENANT = randomUUID();
const OTHER = randomUUID();
const PASSWORD = 'correct-horse-battery';
const ROLES = ['operator', 'technician', 'supervisor', 'head', 'plant_head', 'admin'] as const;

let db: TestDb;
let app: Awaited<ReturnType<typeof buildApp>>;
const token = new Map<string, string>();
const machines: string[] = [];
let otherMachine = '';
let otherTicket = '';

type Res = Awaited<ReturnType<typeof app.inject>>;
const jpeg = (seed: string) =>
  Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from(seed)]);
const host = (who: string) => (who === 'stranger' ? 'other.localhost' : 'cosmos.localhost');
const auth = (who: string) => ({
  host: host(who),
  authorization: `Bearer ${token.get(who)}`,
});
const upload = (id: string, who: string, bytes: Buffer, name = 'pump.jpg'): Promise<Res> =>
  app.inject({
    method: 'POST',
    url: `/api/v1/tickets/${id}/photos`,
    headers: {
      ...auth(who),
      'content-type': 'application/octet-stream',
      'x-file-name': encodeURIComponent(name),
    },
    payload: bytes,
  });
const get = (url: string, who = 'admin'): Promise<Res> =>
  app.inject({ method: 'GET', url, headers: auth(who) });

async function raise(who = 'technician'): Promise<string> {
  const machineId = who === 'stranger' ? otherMachine : (machines.shift() as string);
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/tickets',
    headers: {
      ...auth(who),
      'content-type': 'application/json',
      'idempotency-key': randomUUID(),
    },
    payload: { machineId, problem: 'Coolant leak' },
  });
  expect(res.statusCode).toBe(201);
  return res.json().ticket.id as string;
}

beforeAll(async () => {
  db = await startTestDb();
  const passwordHash = await hash(PASSWORD, {
    algorithm: 2,
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1,
  });
  for (const [tenant, slug] of [
    [TENANT, 'cosmos'],
    [OTHER, 'other'],
  ] as const) {
    await db.admin.query('INSERT INTO tenant (id, slug, name) VALUES ($1, $2, $2)', [tenant, slug]);
    const segment = randomUUID();
    await db.admin.query(
      "INSERT INTO segment (id, tenant_id, code, name, sort) VALUES ($1, $2, 'CNC', 'CNC', 0)",
      [segment, tenant],
    );
    const id = randomUUID();
    if (tenant === OTHER) otherMachine = id;
    for (let i = 0; i < (tenant === TENANT ? 8 : 1); i += 1) {
      const machineId = tenant === TENANT ? randomUUID() : id;
      if (tenant === TENANT) machines.push(machineId);
      await db.admin.query(
        "INSERT INTO machine (id, tenant_id, code, segment_id, category, cell, criticality) VALUES ($1, $2, $3, $4, 'VMC', 'C', 'A')",
        [machineId, tenant, `M-${i}`, segment],
      );
    }
    await db.admin.query(
      "INSERT INTO ref_counter (tenant_id, prefix, next_value) VALUES ($1, 'BD', 1)",
      [tenant],
    );
  }
  const users: Array<[string, string, string]> = [
    ...ROLES.map((r): [string, string, string] => [r, r, TENANT]),
    ['stranger', 'technician', OTHER],
  ];
  for (const [name, role, tenant] of users) {
    const id = randomUUID();
    await db.admin.query(
      "INSERT INTO person (id, tenant_id, name, team, title) VALUES ($1, $2, $3, 'maintenance', 'Technician')",
      [id, tenant, name],
    );
    await db.admin.query(
      'INSERT INTO login (tenant_id, person_id, username, password_hash, role, shared) VALUES ($1, $2, $3, $4, $5, false)',
      [tenant, id, name, passwordHash, role],
    );
  }
  app = await buildApp({ pool: db.app, logger: false, rateLimitMax: 100000 });
  for (const [name] of users) {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      headers: { host: host(name), 'content-type': 'application/json' },
      payload: { username: name, password: PASSWORD },
    });
    token.set(name, res.json().token as string);
  }
  otherTicket = await raise('stranger');
}, 240_000);

afterAll(async () => {
  await app.close();
  await db.stop();
});

describe('photos on a breakdown', () => {
  it('whoever works tickets adds them; the floor, the plant head and the board do not', async () => {
    const id = await raise();
    for (const role of ROLES) {
      const res = await upload(id, role, jpeg(role));
      const want = ['technician', 'supervisor', 'head', 'admin'].includes(role) ? 200 : 403;
      expect(`${role} ${res.statusCode}`).toBe(`${role} ${want}`);
    }
  });

  it('lists them oldest first and hands back the bytes to anyone of the plant', async () => {
    const id = await raise();
    const first = await upload(id, 'technician', jpeg('first'), 'Spindle side.jpg');
    expect(first.json().photo).toMatchObject({ name: 'Spindle side.jpg', size: 9 });
    await upload(id, 'supervisor', jpeg('second'));
    const list = await get(`/api/v1/tickets/${id}/photos`, 'operator');
    expect(list.statusCode).toBe(200);
    const photos = list.json().photos as Array<{ id: string; name: string }>;
    expect(photos.map((p) => p.name)).toEqual(['Spindle side.jpg', 'pump.jpg']);
    const bytes = await get(`/api/v1/tickets/${id}/photos/${photos[0]!.id}`, 'operator');
    expect(bytes.statusCode).toBe(200);
    expect(bytes.headers['content-type']).toBe('image/jpeg');
    expect(bytes.headers['content-security-policy']).toBe('sandbox');
    expect(bytes.rawPayload.equals(jpeg('first'))).toBe(true);
    const audit = await db.admin.query(
      "SELECT count(*)::int AS n FROM audit_log WHERE entity_id = $1 AND action = 'ticket.photo_add'",
      [id],
    );
    expect(audit.rows[0].n).toBe(2);
  });

  it('keeps the same photo sent twice once, and refuses what is not a photo', async () => {
    const id = await raise();
    const a = await upload(id, 'technician', jpeg('same'));
    const b = await upload(id, 'technician', jpeg('same'));
    expect(b.json().photo.id).toBe(a.json().photo.id);
    expect((await get(`/api/v1/tickets/${id}/photos`)).json().photos).toHaveLength(1);
    expect((await upload(id, 'technician', Buffer.from('%PDF-1.4 hello'))).statusCode).toBe(422);
    expect((await upload(id, 'technician', Buffer.from('just text'))).statusCode).toBe(422);
    expect((await upload(id, 'technician', Buffer.alloc(0))).statusCode).toBe(422);
  });

  it("another plant's ticket, a photo of another ticket and a bad id are all 404", async () => {
    const id = await raise();
    const mine = (await upload(id, 'technician', jpeg('mine'))).json().photo.id as string;
    const elsewhere = await raise();
    expect((await get(`/api/v1/tickets/${elsewhere}/photos/${mine}`)).statusCode).toBe(404);
    expect((await get(`/api/v1/tickets/${otherTicket}/photos`)).statusCode).toBe(404);
    expect((await upload(otherTicket, 'admin', jpeg('x'))).statusCode).toBe(404);
    expect((await get(`/api/v1/tickets/${id}/photos/${mine}`, 'stranger')).statusCode).toBe(404);
    expect((await get('/api/v1/tickets/BD-1/photos')).statusCode).toBe(404);
  });
});
