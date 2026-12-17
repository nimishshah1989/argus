import { hash } from '@node-rs/argon2';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  emergencyActiveSchema,
  emergencyDetailSchema,
  emergencyListSchema,
  emergencySettingsSchema,
  EMERGENCY_CHAIN_DEFAULT,
} from '@uptimo/shared';
import { buildApp } from '../src/app.js';
import { processRound } from '../src/modules/safety/index.js';
import { startTestDb, type TestDb } from './harness.js';

/**
 * The emergency button end to end (ADR 0185): a press tells round 1 at once (never the presser), a retried press and
 * a second press at the same place join the open emergency, the kind comes after, rounds repeat with the backup list
 * until someone answers and stop at the plant's last round, only a closer or a named safety officer closes, the
 * presser's own undo works only in the first seconds, and the chain is the plant head's or admin's to set.
 */
type App = Awaited<ReturnType<typeof buildApp>>;

const PASSWORD = 'correct-horse-battery';
const uuid = (tenant: number, n: number) =>
  `${tenant}0000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const PLANT = uuid(1, 1);
const PLANT_B = uuid(2, 1);
const MACHINE = uuid(1, 90);
const HOSTS: Record<string, string> = { bob: 'plant-two' };

/** username → [person id, role, login cell] */
const PEOPLE: Record<string, [string, string, string | null]> = {
  op4: [uuid(1, 20), 'operator', '4'],
  op4b: [uuid(1, 21), 'operator', '4'],
  op7: [uuid(1, 22), 'operator', '7'],
  tech: [uuid(1, 23), 'technician', null],
  sup4: [uuid(1, 24), 'supervisor', '4'],
  sup7: [uuid(1, 25), 'supervisor', '7'],
  head: [uuid(1, 26), 'head', null],
  ph: [uuid(1, 27), 'plant_head', null],
  admin: [uuid(1, 28), 'admin', null],
  board: [uuid(1, 29), 'board', null],
  sleeper: [uuid(1, 30), 'operator', '4'],
  bob: [uuid(2, 20), 'admin', null],
};
const id = (username: string) => PEOPLE[username]![0];

let db: TestDb;
let app: App;
const tokens: Record<string, string> = {};

function call(method: 'GET' | 'POST' | 'PUT', url: string, who: string, payload?: object) {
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

/** Who got a push row for one round of one emergency. */
async function told(emergencyId: string, round: number): Promise<string[]> {
  const { rows } = await db.admin.query(
    `SELECT person_id FROM notification WHERE kind = 'emergency.raised' AND dedupe_key LIKE $1
      ORDER BY person_id`,
    [`emergency:${emergencyId}:r${round}:%`],
  );
  return rows.map((r) => r.person_id as string);
}

const press = (who: string, body: object) => call('POST', '/api/v1/emergencies', who, body);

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
  await admin.query(
    "INSERT INTO machine (id, tenant_id, code, cell) VALUES ($1, $2, 'VMC-12', '4')",
    [MACHINE, PLANT],
  );
  for (const [username, [personId, role, cell]] of Object.entries(PEOPLE)) {
    const tenantId = HOSTS[username] ? PLANT_B : PLANT;
    await admin.query(
      "INSERT INTO person (id, tenant_id, name, team) VALUES ($1, $2, $3, 'maintenance')",
      [personId, tenantId, `Person ${username}`],
    );
    await admin.query(
      'INSERT INTO login (tenant_id, person_id, username, password_hash, role, shared, cell) VALUES ($1, $2, $3, $4, $5, false, $6)',
      [tenantId, personId, username, passwordHash, role, cell],
    );
  }
  app = await buildApp({ pool: db.app, logger: false, rateLimitMax: 100000 });
  for (const username of Object.keys(PEOPLE)) tokens[username] = await login(username);
  // The sleeper signed in two days ago and has not used the app since: off shift, not woken.
  await admin.query(
    `UPDATE session SET last_seen_at = now() - interval '2 days'
      WHERE login_id = (SELECT id FROM login WHERE username = 'sleeper')`,
  );
  // tech is the named safety officer.
  await admin.query(
    `INSERT INTO setting (tenant_id, key, value) VALUES ($1, 'emergency.chain', $2)`,
    [PLANT, JSON.stringify({ ...EMERGENCY_CHAIN_DEFAULT, safetyOfficers: [id('tech')] })],
  );
}, 240_000);

afterAll(async () => {
  await app?.close();
  await db?.stop();
});

describe('a press', () => {
  let emergencyId = '';

  it('raises an emergency and tells round 1 at once, never the presser', async () => {
    const res = await press('op4', { clientKey: 'press-0001-abc', machineId: MACHINE });
    expect(res.statusCode, res.body).toBe(201);
    const { emergency, timeline } = emergencyDetailSchema.parse(res.json());
    emergencyId = emergency.id;
    expect(emergency).toMatchObject({
      kind: 'unknown',
      status: 'open',
      cell: '4',
      round: 1,
      machine: { id: MACHINE, code: 'VMC-12' },
    });
    expect(emergency.me.mistakeUntil).not.toBeNull();
    // Everyone on site (seen today), as Nimish asked on 16 Dec; never the presser, the sleeper (off shift), the board
    // login or another plant.
    const expected = ['op4b', 'op7', 'tech', 'sup4', 'sup7', 'head', 'ph', 'admin'].map(id).sort();
    expect(await told(emergencyId, 1)).toEqual(expected);
    expect(timeline.map((e) => e.type)).toEqual(['raised', 'alerted']);
    expect(timeline[1]).toMatchObject({ round: 1, withPush: 0 });
    expect(timeline[1]!.told).toHaveLength(8);
  });

  it('tells only the chain when the plant switches "everyone" off', async () => {
    await db.admin.query(
      "UPDATE setting SET value = jsonb_set(value, '{everyone}', 'false') WHERE key = 'emergency.chain'",
    );
    const res = await press('op7', { clientKey: 'press-chain-only', cell: 'Chain test' });
    const otherId = res.json().emergency.id as string;
    // Safety officer, plant head, and (no roster) every supervisor seen lately; nobody of another cell.
    expect(await told(otherId, 1)).toEqual(['tech', 'ph', 'sup4', 'sup7'].map(id).sort());
    await db.admin.query(
      "UPDATE setting SET value = jsonb_set(value, '{everyone}', 'true') WHERE key = 'emergency.chain'",
    );
    await db.admin.query(
      "UPDATE emergency SET status = 'closed', closed_at = now(), outcome = 'false_alarm' WHERE id = $1",
      [otherId],
    );
  });

  it('answers a retried press with the same emergency', async () => {
    const res = await press('op4', { clientKey: 'press-0001-abc', machineId: MACHINE });
    expect(res.statusCode).toBe(201);
    expect(res.json().emergency.id).toBe(emergencyId);
  });

  it('joins a second press at the same cell, and takes its kind', async () => {
    const res = await press('op4b', { clientKey: 'press-0002-abc', cell: '4', kind: 'fire' });
    const { emergency, timeline } = emergencyDetailSchema.parse(res.json());
    expect(emergency.id).toBe(emergencyId);
    expect(emergency.kind).toBe('fire');
    expect(timeline.map((e) => e.type)).toContain('pressed_again');
    const { rows } = await db.admin.query(
      "SELECT count(*)::int AS n FROM emergency WHERE status = 'open'",
    );
    expect(rows[0].n).toBe(1);
  });

  it('turns every screen red: the wall board sees it, only the presser may undo', async () => {
    const board = emergencyActiveSchema.parse(
      (await call('GET', '/api/v1/emergencies/active', 'board')).json(),
    );
    expect(board.emergencies).toHaveLength(1);
    expect(board.emergencies[0]!.me).toMatchObject({
      mayRespond: false,
      mayClose: false,
      mistakeUntil: null,
    });
    const mine = (await call('GET', '/api/v1/emergencies/active', 'op4')).json();
    expect(mine.emergencies[0].me.mistakeUntil).not.toBeNull();
  });

  it('repeats with the backup list while nobody answers', async () => {
    const result = await processRound(
      db.app,
      null,
      { tenantId: PLANT, emergencyId, round: 2 },
      new Date(),
    );
    expect(result).toBe('sent');
    const round2 = await told(emergencyId, 2);
    expect(round2).toEqual(
      expect.arrayContaining([id('head'), id('admin'), id('sup4'), id('tech')]),
    );
    expect(round2).not.toContain(id('op4'));
    // A round already sent is not sent twice.
    expect(
      await processRound(db.app, null, { tenantId: PLANT, emergencyId, round: 2 }, new Date()),
    ).toBe('skipped');
  });

  it('keeps every "I\'m going"; the board login cannot answer', async () => {
    expect(
      (await call('POST', `/api/v1/emergencies/${emergencyId}/respond`, 'board')).statusCode,
    ).toBe(403);
    const first = await call('POST', `/api/v1/emergencies/${emergencyId}/respond`, 'sup4');
    expect(first.statusCode, first.body).toBe(200);
    await call('POST', `/api/v1/emergencies/${emergencyId}/respond`, 'tech');
    await call('POST', `/api/v1/emergencies/${emergencyId}/respond`, 'sup4');
    const { emergency } = emergencyDetailSchema.parse(
      (await call('GET', `/api/v1/emergencies/${emergencyId}`, 'sup4')).json(),
    );
    expect(emergency.responders.map((r) => r.personId)).toEqual([id('sup4'), id('tech')]);
    expect(emergency.firstResponseAt).not.toBeNull();
    expect(emergency.me.responded).toBe(true);
  });

  it('stops the rounds once someone answered', async () => {
    expect(
      await processRound(db.app, null, { tenantId: PLANT, emergencyId, round: 3 }, new Date()),
    ).toBe('skipped');
  });

  it('is closed by a supervisor, never an operator, and leaves every screen', async () => {
    const body = { outcome: 'handled', injured: false, note: 'Coolant tray fire put out with CO2' };
    expect(
      (await call('POST', `/api/v1/emergencies/${emergencyId}/close`, 'op4', body)).statusCode,
    ).toBe(403);
    const closed = await call('POST', `/api/v1/emergencies/${emergencyId}/close`, 'sup7', body);
    expect(closed.statusCode, closed.body).toBe(200);
    expect(closed.json().emergency).toMatchObject({
      status: 'closed',
      outcome: 'handled',
      note: body.note,
    });
    const active = (await call('GET', '/api/v1/emergencies/active', 'board')).json();
    expect(active.emergencies).toEqual([]);
  });
});

describe('closing and undoing', () => {
  it('lets the named safety officer close, and refuses a second close', async () => {
    const raised = await press('op7', { clientKey: 'press-0003-abc', cell: '7' });
    const emergencyId = raised.json().emergency.id as string;
    const body = { outcome: 'all_clear', injured: false, note: 'Smell was the coolant, all clear' };
    const closed = await call('POST', `/api/v1/emergencies/${emergencyId}/close`, 'tech', body);
    expect(closed.statusCode, closed.body).toBe(200);
    expect(closed.json().emergency).toMatchObject({
      status: 'closed',
      outcome: 'all_clear',
      injured: false,
    });
    expect(
      (await call('POST', `/api/v1/emergencies/${emergencyId}/close`, 'sup7', body)).statusCode,
    ).toBe(409);
  });

  it('lets only the presser undo, and only in the first seconds', async () => {
    const raised = await press('op7', { clientKey: 'press-0004-abc', cell: 'Stores' });
    const emergencyId = raised.json().emergency.id as string;
    expect(
      (await call('POST', `/api/v1/emergencies/${emergencyId}/mistake`, 'op4')).statusCode,
    ).toBe(403);
    await db.admin.query(
      "UPDATE emergency SET raised_at = now() - interval '20 seconds' WHERE id = $1",
      [emergencyId],
    );
    expect(
      (await call('POST', `/api/v1/emergencies/${emergencyId}/mistake`, 'op7')).statusCode,
    ).toBe(409);
    await db.admin.query('UPDATE emergency SET raised_at = now() WHERE id = $1', [emergencyId]);
    const undone = await call('POST', `/api/v1/emergencies/${emergencyId}/mistake`, 'op7');
    expect(undone.json().emergency).toMatchObject({ status: 'closed', outcome: 'mistake' });
  });

  it("ends the rounds at the plant's last round", async () => {
    const raised = await press('op7', { clientKey: 'press-0005-abc', cell: 'Paint shop' });
    const emergencyId = raised.json().emergency.id as string;
    await db.admin.query(
      "UPDATE setting SET value = jsonb_set(value, '{maxRounds}', '1') WHERE key = 'emergency.chain'",
    );
    expect(
      await processRound(db.app, null, { tenantId: PLANT, emergencyId, round: 2 }, new Date()),
    ).toBe('ended');
    const { timeline } = emergencyDetailSchema.parse(
      (await call('GET', `/api/v1/emergencies/${emergencyId}`, 'sup7')).json(),
    );
    expect(timeline.at(-1)!.type).toBe('rounds_ended');
  });
});

describe('the log and the plant boundary', () => {
  it('is read by supervisors and above, not operators', async () => {
    const log = await call('GET', '/api/v1/emergencies', 'sup7');
    expect(log.statusCode).toBe(200);
    expect(emergencyListSchema.parse(log.json()).rows.length).toBeGreaterThanOrEqual(5);
    expect((await call('GET', '/api/v1/emergencies', 'op4')).statusCode).toBe(403);
  });

  it("never shows one plant's emergency to another", async () => {
    const { rows } = await db.admin.query('SELECT id FROM emergency LIMIT 1');
    expect((await call('GET', `/api/v1/emergencies/${rows[0].id}`, 'bob')).statusCode).toBe(404);
    const active = (await call('GET', '/api/v1/emergencies/active', 'bob')).json();
    expect(active.emergencies).toEqual([]);
  });
});

describe('the chain settings', () => {
  it("are the plant head's and the admin's", async () => {
    expect((await call('GET', '/api/v1/settings/emergency', 'head')).statusCode).toBe(403);
    const res = await call('GET', '/api/v1/settings/emergency', 'ph');
    expect(res.statusCode, res.body).toBe(200);
    const settings = emergencySettingsSchema.parse(res.json());
    expect(settings.chain.safetyOfficers).toEqual([id('tech')]);
    expect(settings.readiness.withPush).toBe(0);
    expect(settings.readiness.noPush.map((p) => p.id)).toContain(id('tech'));
    expect(settings.people.map((p) => p.id)).not.toContain(id('bob'));
  });

  it('refuse a person from another plant and save a good chain with an audit line', async () => {
    const bad = { ...EMERGENCY_CHAIN_DEFAULT, safetyOfficers: [id('bob')] };
    expect((await call('PUT', '/api/v1/settings/emergency', 'admin', bad)).statusCode).toBe(422);
    const good = { ...EMERGENCY_CHAIN_DEFAULT, safetyOfficers: [id('head')], waitSeconds: 30 };
    const res = await call('PUT', '/api/v1/settings/emergency', 'admin', good);
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json().chain).toMatchObject({ safetyOfficers: [id('head')], waitSeconds: 30 });
    const { rows } = await db.admin.query(
      "SELECT count(*)::int AS n FROM audit_log WHERE action = 'emergency_chain.update'",
    );
    expect(rows[0].n).toBe(1);
  });
});
