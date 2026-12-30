import { hash } from '@node-rs/argon2';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  floorConfigSchema,
  floorLiveSchema,
  floorPersonLogSchema,
  floorRulesReplySchema,
  FLOOR_RULES_DEFAULT,
} from '@uptimo/shared';
import { buildApp } from '../src/app.js';
import { gateCode, watchTenant } from '../src/modules/floor/index.js';
import { withTenant } from '../src/kernel/index.js';
import { startTestDb, type TestDb } from './harness.js';

/**
 * Floor Mode end to end (ADR 0340): HR links a phone with a one-time code, the phone pulls its rules and key and sends
 * its log; the log is append-only and a batch sent twice is stored once; HR sees problems first, adds notes, unlinks;
 * a silent phone is "stopped reporting" and sends one alert; code screens show the codes the phone accepts.
 */
type App = Awaited<ReturnType<typeof buildApp>>;

const PASSWORD = 'correct-horse-battery';
const uuid = (tenant: number, n: number) =>
  `${tenant}0000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const PLANT = uuid(1, 1);
const PLANT_B = uuid(2, 1);
const HOSTS: Record<string, string> = { bob: 'plant-two' };
const PEOPLE: Record<string, [string, string, string]> = {
  op: [uuid(1, 20), 'operator', 'production'],
  sup: [uuid(1, 24), 'supervisor', 'maintenance'],
  head: [uuid(1, 26), 'head', 'maintenance'],
  ph: [uuid(1, 27), 'plant_head', 'maintenance'],
  admin: [uuid(1, 28), 'admin', 'maintenance'],
  bob: [uuid(2, 20), 'admin', 'maintenance'],
};
const WORKER = uuid(1, 50);
const WORKER2 = uuid(1, 51);
const id = (u: string) => PEOPLE[u]![0];

let db: TestDb;
let app: App;
const tokens: Record<string, string> = {};

function call(
  method: 'GET' | 'POST' | 'PUT' | 'DELETE',
  url: string,
  who: string,
  payload?: object,
) {
  return app.inject({
    method,
    url,
    headers: {
      host: `${HOSTS[who] ?? 'cosmos'}.localhost`,
      authorization: `Bearer ${tokens[who]}`,
      ...(payload ? { 'content-type': 'application/json' } : {}),
    },
    ...(payload ? { payload } : {}),
  });
}

function phoneOn(host: string, url: string, token: string) {
  return app.inject({
    method: 'GET',
    url,
    headers: { host: `${host}.localhost`, authorization: `Bearer ${token}` },
  });
}

function phone(method: 'GET' | 'POST', url: string, token: string | null, payload?: object) {
  const host = 'cosmos';
  return app.inject({
    method,
    url,
    headers: {
      host: `${host}.localhost`,
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(payload ? { 'content-type': 'application/json' } : {}),
    },
    ...(payload ? { payload } : {}),
  });
}

async function login(username: string): Promise<string> {
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    headers: {
      host: `${HOSTS[username] ?? 'cosmos'}.localhost`,
      'content-type': 'application/json',
    },
    payload: { username, password: PASSWORD },
  });
  expect(res.statusCode, res.body).toBe(200);
  return res.json().token as string;
}

async function linkCode(personId: string): Promise<string> {
  const res = await call('POST', `/api/v1/floor/people/${personId}/link`, 'head');
  expect(res.statusCode, res.body).toBe(201);
  const { code, qr } = res.json() as { code: string; qr: string };
  expect(qr).toBe(`UPTIMO-PAIR:https://cosmos.uptimo.test:${code}`);
  return code;
}

async function pair(code: string, installId = crypto.randomUUID()) {
  return phone('POST', '/api/v1/floor/phone/pair', null, {
    code,
    installId,
    model: 'Test A14',
    android: '14',
    appVersion: '0.5.0',
  });
}

const ago = (min: number) => new Date(Date.now() - min * 60_000).toISOString();
const ev = (type: string, minAgo: number, data: object = {}) => ({
  id: crypto.randomUUID(),
  type,
  atPhone: ago(minAgo),
  data,
});

beforeAll(async () => {
  db = await startTestDb();
  const passwordHash = await hash(PASSWORD, {
    algorithm: 2,
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1,
  });
  const { admin } = db;
  await admin.query(
    "INSERT INTO tenant (id, slug, name, time_zone) VALUES ($1, 'cosmos', 'Cosmos', 'Asia/Kolkata'), ($2, 'plant-two', 'Plant Two', 'Asia/Kolkata')",
    [PLANT, PLANT_B],
  );
  for (const [username, [personId, role, team]] of Object.entries(PEOPLE)) {
    const tenantId = HOSTS[username] ? PLANT_B : PLANT;
    await admin.query('INSERT INTO person (id, tenant_id, name, team) VALUES ($1, $2, $3, $4)', [
      personId,
      tenantId,
      `Person ${username}`,
      team,
    ]);
    await admin.query(
      'INSERT INTO login (tenant_id, person_id, username, password_hash, role, shared) VALUES ($1, $2, $3, $4, $5, false)',
      [tenantId, personId, username, passwordHash, role],
    );
  }
  await admin.query(
    "INSERT INTO person (id, tenant_id, name, team, cell) VALUES ($1, $3, 'Worker One', 'production', '3'), ($2, $3, 'Worker Two', 'production', '1')",
    [WORKER, WORKER2, PLANT],
  );
  app = await buildApp({
    pool: db.app,
    logger: false,
    rateLimitMax: 100000,
    publicBaseDomain: 'uptimo.test',
  });
  for (const username of Object.keys(PEOPLE)) tokens[username] = await login(username);
}, 240_000);

afterAll(async () => {
  await app?.close();
  await db?.stop();
});

describe('rights', () => {
  it('refuses an operator everything, lets a supervisor look but not link', async () => {
    expect((await call('GET', '/api/v1/floor/live', 'op')).statusCode).toBe(403);
    expect((await call('GET', '/api/v1/floor/live', 'sup')).statusCode).toBe(200);
    expect((await call('POST', `/api/v1/floor/people/${WORKER}/link`, 'sup')).statusCode).toBe(403);
    expect((await call('GET', '/api/v1/floor/rules', 'head')).statusCode).toBe(403);
    expect((await call('GET', '/api/v1/floor/rules', 'ph')).statusCode).toBe(200);
  });
});

describe('pair address', () => {
  it('puts the address the HR person is on into the QR, so the demo and trials need no setting', async () => {
    for (const host of ['cosmos.plants.example', 'cosmos.demo.plants.example']) {
      const res = await app.inject({
        method: 'POST',
        url: `/api/v1/floor/people/${WORKER2}/link`,
        headers: { host, authorization: `Bearer ${tokens.head}` },
      });
      expect(res.statusCode, res.body).toBe(201);
      const { code, qr } = res.json() as { code: string; qr: string };
      expect(qr).toBe(`UPTIMO-PAIR:https://${host}:${code}`);
    }
  });
});

let token = '';
let deviceId = '';

describe('linking', () => {
  it('links a phone with a one-time code and hands it its config', async () => {
    const code = await linkCode(WORKER);
    const res = await pair(code.toLowerCase().replace(/(.{4})/g, '$1 '));
    expect(res.statusCode, res.body).toBe(201);
    const body = res.json();
    token = body.deviceToken;
    deviceId = body.deviceId;
    expect(token).toMatch(/^fd_[A-Za-z0-9_-]{43}$/);
    expect(body.person).toEqual({ id: WORKER, name: 'Worker One' });
    const config = floorConfigSchema.parse(body.config);
    expect(config.codes.secret).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(config.codes.previousSecret).toBeNull();
    expect(config.allowSms).toBe(true);
    // The same code works once.
    expect((await pair(code)).json().error.code).toBe('pair_code_unknown');
  });

  it('refuses an expired code with 410', async () => {
    const code = await linkCode(WORKER2);
    await db.admin.query(
      "UPDATE floor_phone SET pair_expires_at = now() - interval '1 minute' WHERE status = 'pending'",
    );
    const res = await pair(code);
    expect(res.statusCode).toBe(410);
  });

  it('keeps device tokens and logins apart, and plants apart', async () => {
    expect((await phone('GET', '/api/v1/floor/phone/config', tokens.op!)).statusCode).toBe(401);
    expect((await phone('GET', '/api/v1/floor/live', token)).statusCode).toBe(401);
    const other = await phoneOn('plant-two', '/api/v1/floor/phone/config', token);
    expect(other.json().error.code).toBe('device_unlinked');
    const config = await phone('GET', '/api/v1/floor/phone/config', token);
    expect(config.statusCode).toBe(200);
    expect(config.json().heartbeatSeconds).toBe(300); // 15-min quiet rule: a beat every 5 min, 3 per quiet window
  });
});

describe('the log', () => {
  it('stores a batch once, refuses unknown types and future times, marks late lines, drops unknown keys', async () => {
    const events = [
      ev('shift_started', 30, { how: 'entry_code' }),
      ev('heartbeat', 1, {
        battery: 64,
        charging: false,
        network: 'wifi',
        mode: 'blocking',
        app: 'whatsapp',
      }),
      { ...ev('youtube_opened', 1) },
      { ...ev('heartbeat', -60 * 25) },
    ];
    const first = await phone('POST', '/api/v1/floor/phone/events', token, { events });
    expect(first.statusCode, first.body).toBe(200);
    expect(first.json()).toMatchObject({ accepted: 2, duplicates: 0 });
    expect(
      first
        .json()
        .rejected.map((r: { reason: string }) => r.reason)
        .sort(),
    ).toEqual(['bad_time', 'unknown_type']);
    const again = await phone('POST', '/api/v1/floor/phone/events', token, { events });
    expect(again.json()).toMatchObject({ accepted: 0, duplicates: 2 });
    const { rows } = await db.admin.query(
      "SELECT type, delayed, data FROM floor_log WHERE person_id = $1 AND source = 'phone' ORDER BY at",
      [WORKER],
    );
    expect(rows.map((r) => [r.type, r.delayed])).toEqual([
      ['shift_started', true],
      ['heartbeat', false],
    ]);
    expect(rows[1].data).toEqual({
      battery: 64,
      charging: false,
      network: 'wifi',
      mode: 'blocking',
    });
  });

  it('cannot be changed or cut by the app', async () => {
    await expect(
      withTenant(db.app, PLANT, (tx) => tx.query("UPDATE floor_log SET type = 'note'")),
    ).rejects.toThrow(/permission denied/);
    await expect(
      withTenant(db.app, PLANT, (tx) => tx.query('DELETE FROM floor_log')),
    ).rejects.toThrow(/permission denied/);
  });
});

describe('what HR sees', () => {
  it('shows the phone on the floor, then on break', async () => {
    let live = floorLiveSchema.parse((await call('GET', '/api/v1/floor/live', 'sup')).json());
    expect(live.people).toHaveLength(1);
    expect(live.people[0]).toMatchObject({ personId: WORKER, status: 'on_floor', battery: 64 });
    expect(live.noPhone).toBe(2); // the operator and Worker Two, production people without a phone
    expect(live.noPhonePeople.map((p) => p.personId)).toContain(WORKER2);
    await phone('POST', '/api/v1/floor/phone/events', token, {
      events: [ev('break_started', 0, { minutes: 10 })],
    });
    live = floorLiveSchema.parse((await call('GET', '/api/v1/floor/live', 'sup')).json());
    expect(live.people[0]!.status).toBe('on_break');
    expect(live.people[0]!.breakUntil).not.toBeNull();
  });

  it('a silent phone reads "stopped reporting" and sends one alert, cleared when it reports again', async () => {
    await phone('POST', '/api/v1/floor/phone/events', token, {
      events: [ev('break_ended', 0, { how: 'entry_code' })],
    });
    await db.admin.query(
      "UPDATE floor_phone SET last_seen_at = now() - interval '20 minutes' WHERE id = $1",
      [deviceId],
    );
    const live = floorLiveSchema.parse((await call('GET', '/api/v1/floor/live', 'sup')).json());
    expect(live.people[0]!.status).toBe('quiet');
    const first = await withTenant(db.app, PLANT, (tx) => watchTenant(tx, null, PLANT, new Date()));
    const second = await withTenant(db.app, PLANT, (tx) =>
      watchTenant(tx, null, PLANT, new Date()),
    );
    expect(first.sent).toBe(1);
    expect(second.sent).toBe(0);
    const pushed = await db.admin.query(
      "SELECT person_id FROM notification WHERE kind = 'floor.alert' ORDER BY person_id",
    );
    expect(pushed.rows.map((r) => r.person_id)).toEqual([id('ph'), id('admin')].sort());
    await phone('POST', '/api/v1/floor/phone/events', token, {
      events: [ev('heartbeat', 0, { battery: 60 })],
    });
    const third = await withTenant(db.app, PLANT, (tx) => watchTenant(tx, null, PLANT, new Date()));
    expect(third.cleared).toBe(1);
    const log = floorPersonLogSchema.parse(
      (await call('GET', `/api/v1/floor/people/${WORKER}`, 'sup')).json(),
    );
    // quiet from the last report (20 min ago) until it cleared: S77's "(N min)" in the last 30 days
    expect(log.month.quietAlerts).toBe(1);
    expect(log.month.quietMinutes).toBeGreaterThanOrEqual(19);
    expect(log.month.quietMinutes).toBeLessThanOrEqual(21);
  });

  it('keeps the app version a phone reports after an update, so HR can spot old builds', async () => {
    await phone('POST', '/api/v1/floor/phone/events', token, {
      events: [ev('heartbeat', 0, { battery: 70, appVersion: '9.9.9-test' })],
    });
    const live = floorLiveSchema.parse((await call('GET', '/api/v1/floor/live', 'sup')).json());
    expect(live.people.find((p) => p.personId === WORKER)?.phone?.appVersion).toBe('9.9.9-test');
  });

  it('a crash loop shows on the live list and clears by itself after 10 quiet minutes', async () => {
    const statusNow = async () =>
      floorLiveSchema
        .parse((await call('GET', '/api/v1/floor/live', 'sup')).json())
        .people.find((p) => p.personId === WORKER)?.status;
    // a loop 30 min back, normal reports since: over (the live list reads only the newest heartbeat)
    await phone('POST', '/api/v1/floor/phone/events', token, {
      events: [
        ev('app_was_off', 31, { reason: 'crash', seconds: 0 }),
        ev('phone_check', 30, { passed: false, failed: ['crash_loop'] }),
        ev('heartbeat', 0, { battery: 70 }),
      ],
    });
    expect(await statusNow()).not.toBe('protection_off');
    // a loop now, no report after it: a live problem
    await phone('POST', '/api/v1/floor/phone/events', token, {
      events: [ev('phone_check', 0, { passed: false, failed: ['crash_loop'] })],
    });
    expect(await statusNow()).toBe('protection_off');
  });

  it('keeps notes beside a line, with the writer and time', async () => {
    // The plant day the shift started on (30 min back): between 00:00 and 00:30 in the plant that is yesterday.
    const startedDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(
      new Date(ago(30)),
    );
    const dayLog = `/api/v1/floor/people/${WORKER}?day=${startedDay}`;
    const log = floorPersonLogSchema.parse((await call('GET', dayLog, 'sup')).json());
    const started = log.lines.find((l) => l.type === 'shift_started')!;
    expect(log.summary).toBeNull(); // no roster shift: the page still lists the lines
    expect(
      (await call('POST', `/api/v1/floor/people/${WORKER}/notes`, 'sup', { text: 'x' })).statusCode,
    ).toBe(403);
    const res = await call('POST', `/api/v1/floor/people/${WORKER}/notes`, 'head', {
      aboutId: started.id,
      text: 'Spoke to him about the late start.',
    });
    expect(res.statusCode, res.body).toBe(201);
    const after = floorPersonLogSchema.parse((await call('GET', dayLog, 'sup')).json());
    expect(after.lines.find((l) => l.id === started.id)!.notes).toMatchObject([
      { by: 'Person head', text: 'Spoke to him about the late start.' },
    ]);
    expect(after.phone).toMatchObject({ model: 'Test A14', android: '14' });
    expect(after.phone?.linkedBy).toEqual(expect.any(String)); // who made the pair code (S77)
    const wrong = await call('POST', `/api/v1/floor/people/${WORKER2}/notes`, 'head', {
      aboutId: started.id,
      text: 'x',
    });
    expect(wrong.statusCode).toBe(404);
  });

  it('downloads the Excel', async () => {
    const day = new Date().toISOString().slice(0, 10);
    const res = await call('GET', `/api/v1/floor/export?from=${day}&to=${day}`, 'sup');
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toContain('spreadsheetml');
    expect(res.rawPayload.subarray(0, 2).toString()).toBe('PK');
    const one = await call(
      'GET',
      `/api/v1/floor/export?from=${day}&to=${day}&personId=${WORKER}`,
      'sup',
    );
    expect(one.statusCode).toBe(200);
    expect(
      (await call('GET', `/api/v1/floor/export?from=${day}&to=${day}&personId=nope`, 'sup'))
        .statusCode,
    ).toBe(422);
    expect(
      (await call('GET', `/api/v1/floor/export?from=${day}&to=2027-12-31`, 'sup')).statusCode,
    ).toBe(422);
  });
});

describe('rules, key and code screens', () => {
  it('saves the rules and the phone sees the new version', async () => {
    const before = (await phone('GET', '/api/v1/floor/phone/config', token)).json().configVersion;
    const res = await call('PUT', '/api/v1/floor/rules', 'ph', {
      ...FLOOR_RULES_DEFAULT,
      allowSms: false,
      allowedPackages: ['com.example.erp'],
    });
    expect(res.statusCode, res.body).toBe(200);
    floorRulesReplySchema.parse(res.json());
    const config = floorConfigSchema.parse(
      (await phone('GET', '/api/v1/floor/phone/config', token)).json(),
    );
    expect(config.configVersion).not.toBe(before);
    expect(config).toMatchObject({ allowSms: false, allowedPackages: ['com.example.erp'] });
  });

  it('a new key keeps the old one working for a day', async () => {
    const old = floorConfigSchema.parse(
      (await phone('GET', '/api/v1/floor/phone/config', token)).json(),
    ).codes;
    expect((await call('POST', '/api/v1/floor/rules/key', 'ph')).statusCode).toBe(200);
    const now = floorConfigSchema.parse(
      (await phone('GET', '/api/v1/floor/phone/config', token)).json(),
    ).codes;
    expect(now.secretVersion).toBe(old.secretVersion + 1);
    expect(now.previousSecret).toBe(old.secret);
    expect(now.previousValidUntil).not.toBeNull();
  });

  it('a code screen shows the codes the phone checks, and never gets the key', async () => {
    const made = await call('POST', '/api/v1/floor/screens', 'head', { label: 'Main gate' });
    expect(made.statusCode, made.body).toBe(201);
    const linked = await pair(made.json().code);
    expect(linked.json()).toMatchObject({ kind: 'screen', person: null, config: null });
    const screen = linked.json().deviceToken as string;
    expect((await phone('GET', '/api/v1/floor/phone/config', screen)).statusCode).toBe(401);
    const codes = await phone('GET', '/api/v1/floor/screen/codes', screen);
    expect(codes.statusCode, codes.body).toBe(200);
    const secret = floorConfigSchema.parse(
      (await phone('GET', '/api/v1/floor/phone/config', token)).json(),
    ).codes.secret;
    const window = Math.floor(Date.parse(codes.json().serverTime) / 1000 / 30);
    expect(codes.json()).toMatchObject({
      label: 'Main gate',
      entry: gateCode(secret, 'entry', window),
      exit: gateCode(secret, 'exit', window),
    });
  });

  it('matches the phone app test vector', () => {
    expect(gateCode('k', 'exit', 5)).toBe('UPTIMO-EXIT:5:10385a77381569c1');
  });
});

describe('unlinking', () => {
  it('a new phone replaces the old; HR unlink ends it; the phone hears device_unlinked', async () => {
    const code = await linkCode(WORKER);
    const second = await pair(code);
    expect(second.statusCode).toBe(201);
    expect((await phone('GET', '/api/v1/floor/phone/config', token)).json().error.code).toBe(
      'device_unlinked',
    );
    const newToken = second.json().deviceToken as string;
    const res = await call('DELETE', `/api/v1/floor/phones/${second.json().deviceId}`, 'head');
    expect(res.statusCode, res.body).toBe(200);
    expect(
      (await phone('POST', '/api/v1/floor/phone/events', newToken, { events: [] })).statusCode,
    ).toBe(401);
    const log = floorPersonLogSchema.parse(
      (await call('GET', `/api/v1/floor/people/${WORKER}`, 'sup')).json(),
    );
    expect(log.lines.filter((l) => l.type === 'phone_unlinked')).toHaveLength(2);
    expect(log.installs).toBe(2);
    expect(log.now.status).toBe('no_phone');
  });
});
