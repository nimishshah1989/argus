import { randomUUID } from 'node:crypto';
import { hash } from '@node-rs/argon2';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { startTestDb, type TestDb } from './harness.js';

/**
 * Documents on a machine (Bhaven's review row 84, ADR 0222): the floor and the desk read them; whoever works tickets or
 * manages manuals adds one; only the maintenance head and admin remove one, and a removed file keeps its row.
 */
const TENANT = randomUUID();
const OTHER = randomUUID();
const PASSWORD = 'correct-horse-battery';
const ROLES = [
  'operator',
  'technician',
  'supervisor',
  'head',
  'plant_head',
  'admin',
  'board',
] as const;

let db: TestDb;
let app: Awaited<ReturnType<typeof buildApp>>;
const token = new Map<string, string>();
const machines: string[] = [];
let otherMachine = '';

type Res = Awaited<ReturnType<typeof app.inject>>;
const pdf = (seed: string) => Buffer.from(`%PDF-1.4 ${seed}`);
const jpeg = (seed: string) =>
  Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from(seed)]);
const host = (who: string) => (who === 'stranger' ? 'other.localhost' : 'cosmos.localhost');
const auth = (who: string) => ({
  host: host(who),
  authorization: `Bearer ${token.get(who)}`,
});
const upload = (id: string, who: string, bytes: Buffer, name = 'manual.pdf'): Promise<Res> =>
  app.inject({
    method: 'POST',
    url: `/api/v1/machines/${id}/files`,
    headers: {
      ...auth(who),
      'content-type': 'application/octet-stream',
      'x-file-name': encodeURIComponent(name),
    },
    payload: bytes,
  });
const get = (url: string, who = 'admin'): Promise<Res> =>
  app.inject({ method: 'GET', url, headers: auth(who) });

const post = (url: string, who = 'admin'): Promise<Res> =>
  app.inject({ method: 'POST', url, headers: auth(who) });
const next = (): string => machines.shift() as string;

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
    for (let i = 0; i < (tenant === TENANT ? 10 : 1); i += 1) {
      const machineId = tenant === TENANT ? randomUUID() : id;
      if (tenant === TENANT) machines.push(machineId);
      await db.admin.query(
        "INSERT INTO machine (id, tenant_id, code, segment_id, category, cell, criticality) VALUES ($1, $2, $3, $4, 'VMC', 'C', 'A')",
        [machineId, tenant, `M-${i}`, segment],
      );
    }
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
}, 240_000);

afterAll(async () => {
  await app.close();
  await db.stop();
});

describe('documents on a machine', () => {
  it('whoever works tickets or manages manuals adds one; the operator, plant head and board do not', async () => {
    const id = next();
    for (const role of ROLES) {
      const res = await upload(id, role, pdf(role));
      const want = ['technician', 'supervisor', 'head', 'admin'].includes(role) ? 200 : 403;
      expect(`${role} ${res.statusCode}`).toBe(`${role} ${want}`);
    }
  });

  it('lists them newest first with the uploader and type, and hands back the bytes to the floor', async () => {
    const id = next();
    const first = await upload(id, 'technician', pdf('first'), 'Spindle manual.pdf');
    expect(first.statusCode).toBe(200);
    expect(first.json().file).toMatchObject({
      name: 'Spindle manual.pdf',
      type: 'application/pdf',
      uploadedBy: 'technician',
    });
    await upload(id, 'head', jpeg('second'), 'Nameplate.jpg');
    const list = await get(`/api/v1/machines/${id}/files`, 'operator');
    expect(list.statusCode).toBe(200);
    const files = list.json().files as Array<{ id: string; name: string; type: string }>;
    expect(files.map((f) => `${f.name} ${f.type}`)).toEqual([
      'Nameplate.jpg image/jpeg',
      'Spindle manual.pdf application/pdf',
    ]);
    expect(list.json().may).toEqual({ add: false, remove: false });
    expect((await get(`/api/v1/machines/${id}/files`, 'head')).json().may).toEqual({
      add: true,
      remove: true,
    });
    const bytes = await get(`/api/v1/machines/${id}/files/${files[1]!.id}`, 'operator');
    expect(bytes.statusCode).toBe(200);
    expect(bytes.headers['content-type']).toBe('application/pdf');
    expect(bytes.headers['content-security-policy']).toBe('sandbox');
    expect(bytes.rawPayload.equals(pdf('first'))).toBe(true);
    expect((await get(`/api/v1/machines/${id}/files`, 'board')).statusCode).toBe(403);
  });

  it('keeps the same file sent twice once, and refuses what it cannot read', async () => {
    const id = next();
    const a = await upload(id, 'technician', pdf('same'));
    const b = await upload(id, 'technician', pdf('same'));
    expect(b.json().file.id).toBe(a.json().file.id);
    expect((await get(`/api/v1/machines/${id}/files`)).json().files).toHaveLength(1);
    expect((await upload(id, 'technician', Buffer.from('just text'))).statusCode).toBe(422);
    expect((await upload(id, 'technician', Buffer.alloc(0))).statusCode).toBe(422);
  });

  it('only the head and admin remove one; the row and its bytes stay, the audit says who', async () => {
    const id = next();
    const file = (await upload(id, 'technician', pdf('old'))).json().file.id as string;
    expect(
      (await post(`/api/v1/machines/${id}/files/${file}/remove`, 'technician')).statusCode,
    ).toBe(403);
    expect((await post(`/api/v1/machines/${id}/files/${file}/remove`, 'head')).statusCode).toBe(
      200,
    );
    expect((await get(`/api/v1/machines/${id}/files`)).json().files).toHaveLength(0);
    expect((await get(`/api/v1/machines/${id}/files/${file}`)).statusCode).toBe(404);
    expect((await post(`/api/v1/machines/${id}/files/${file}/remove`, 'admin')).statusCode).toBe(
      404,
    );
    const kept = await db.admin.query(
      'SELECT removed_at IS NOT NULL AS removed, content IS NOT NULL AS bytes FROM file WHERE id = $1',
      [file],
    );
    expect(kept.rows[0]).toEqual({ removed: true, bytes: true });
    const audit = await db.admin.query(
      "SELECT action FROM audit_log WHERE entity_id = $1 AND action LIKE 'machine.file%' ORDER BY action",
      [id],
    );
    expect(audit.rows.map((r) => r.action)).toEqual(['machine.file_add', 'machine.file_remove']);
  });

  it("another plant's machine, a file of another machine and a bad id are all 404", async () => {
    const id = next();
    const mine = (await upload(id, 'technician', pdf('mine'))).json().file.id as string;
    const elsewhere = next();
    expect((await get(`/api/v1/machines/${elsewhere}/files/${mine}`)).statusCode).toBe(404);
    expect((await get(`/api/v1/machines/${otherMachine}/files`)).statusCode).toBe(404);
    expect((await upload(otherMachine, 'admin', pdf('x'))).statusCode).toBe(404);
    expect((await get(`/api/v1/machines/${id}/files/${mine}`, 'stranger')).statusCode).toBe(404);
    expect((await get('/api/v1/machines/TC-1/files')).statusCode).toBe(404);
  });
});
