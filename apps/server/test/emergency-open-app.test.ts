import { hash } from '@node-rs/argon2';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  emergencyActiveSchema,
  emergencyDetailSchema,
  EMERGENCY_CHAIN_DEFAULT,
} from '@uptimo/shared';
import { buildApp } from '../src/app.js';
import { startTestDb, type TestDb } from './harness.js';

/**
 * An open app rings for an open emergency (ADR 0185; 23 Dec: a test SOS reached the other phone minutes late). The
 * rounds push only to people seen in the last 10 hours, so a phone signed in yesterday and locked since is told by no
 * round, unless its owner is on the roster for the shift running now. Once its owner opens the app it must ring like
 * everyone else's while the chain says everyone: never for the presser, never on the wall board, and only the strip
 * when the plant switched "everyone" off.
 */
type App = Awaited<ReturnType<typeof buildApp>>;

const PASSWORD = 'correct-horse-battery';
const PLANT = '34000000-0000-4000-8000-000000000001';
const PEOPLE: Record<string, [string, string]> = {
  presser: ['34000000-0000-4000-8000-000000000020', 'operator'],
  sleeper: ['34000000-0000-4000-8000-000000000021', 'operator'],
  board: ['34000000-0000-4000-8000-000000000022', 'board'],
  rostered: ['34000000-0000-4000-8000-000000000023', 'technician'],
};
const SHIFT = '34000000-0000-4000-8000-000000000090';

let db: TestDb;
let app: App;
const tokens: Record<string, string> = {};

function call(method: 'GET' | 'POST', url: string, who: string, payload?: object) {
  return app.inject({
    method,
    url,
    headers: {
      host: 'cosmos.localhost',
      authorization: `Bearer ${tokens[who]}`,
      ...(payload ? { 'content-type': 'application/json' } : {}),
    },
    ...(payload ? { payload } : {}),
  });
}

async function rings(who: string): Promise<boolean | undefined> {
  const res = await call('GET', '/api/v1/emergencies/active', who);
  expect(res.statusCode, res.body).toBe(200);
  return emergencyActiveSchema.parse(res.json()).emergencies[0]?.me.alerted;
}

async function setEveryone(everyone: boolean): Promise<void> {
  await db.admin.query(
    `INSERT INTO setting (tenant_id, key, value) VALUES ($1, 'emergency.chain', $2)
     ON CONFLICT (tenant_id, key) DO UPDATE SET value = EXCLUDED.value`,
    [PLANT, JSON.stringify({ ...EMERGENCY_CHAIN_DEFAULT, everyone })],
  );
}

beforeAll(async () => {
  db = await startTestDb();
  const passwordHash = await hash(PASSWORD, {
    algorithm: 2,
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1,
  });
  await db.admin.query(
    "INSERT INTO tenant (id, slug, name, time_zone) VALUES ($1, 'cosmos', 'Cosmos', 'Asia/Kolkata')",
    [PLANT],
  );
  for (const [username, [personId, role]] of Object.entries(PEOPLE)) {
    await db.admin.query(
      "INSERT INTO person (id, tenant_id, name, team) VALUES ($1, $2, $3, 'production')",
      [personId, PLANT, `Person ${username}`],
    );
    await db.admin.query(
      'INSERT INTO login (tenant_id, person_id, username, password_hash, role, shared, cell) VALUES ($1, $2, $3, $4, $5, false, $6)',
      [PLANT, personId, username, passwordHash, role, '4'],
    );
  }
  app = await buildApp({ pool: db.app, logger: false, rateLimitMax: 100000 });
  for (const username of Object.keys(PEOPLE)) {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      headers: { host: 'cosmos.localhost', 'content-type': 'application/json' },
      payload: { username, password: PASSWORD },
    });
    expect(res.statusCode, res.body).toBe(200);
    tokens[username] = res.json().token as string;
  }
  // Both signed in yesterday, phones locked since: not "on site" by the 10-hour rule alone.
  await db.admin.query(
    `UPDATE session SET last_seen_at = now() - interval '1 day'
      WHERE login_id IN (SELECT id FROM login WHERE username IN ('sleeper', 'rostered'))`,
  );
  // One shift all day long, and the technician is on its roster today.
  await db.admin.query(
    `INSERT INTO shift (id, tenant_id, code, name, starts_at, ends_at, crosses_midnight)
     VALUES ($1, $2, 'D', 'Day', '00:00', '00:00', true)`,
    [SHIFT, PLANT],
  );
  await db.admin.query(
    `INSERT INTO roster_entry (tenant_id, date, shift_id, person_id, level)
     VALUES ($1, (now() AT TIME ZONE 'Asia/Kolkata')::date, $2, $3, 'L1')`,
    [PLANT, SHIFT, PEOPLE.rostered![0]],
  );
  await setEveryone(true);
}, 240_000);

afterAll(async () => {
  await app?.close();
  await db?.stop();
});

describe('an open app', () => {
  it('pushes to someone on the roster for the shift running now, though their phone was locked', async () => {
    const res = await call('POST', '/api/v1/emergencies', 'presser', {
      clientKey: 'open-app-0001',
      cell: '4',
    });
    expect(res.statusCode, res.body).toBe(201);
    const { emergency } = emergencyDetailSchema.parse(res.json());
    const { rows } = await db.admin.query(
      `SELECT person_id FROM notification WHERE dedupe_key LIKE $1`,
      [`emergency:${emergency.id}:r1:%`],
    );
    const told = rows.map((r) => r.person_id);
    expect(told).toContain(PEOPLE.rostered![0]);
    expect(told).not.toContain(PEOPLE.sleeper![0]);
  });

  it('rings for someone no round told, once their app is open', async () => {
    expect(await rings('sleeper')).toBe(true);
  });

  it('never rings for the presser or on the wall board', async () => {
    expect(await rings('presser')).toBe(false);
    expect(await rings('board')).toBe(false);
  });

  it('shows only the strip when the plant switched "everyone" off', async () => {
    await setEveryone(false);
    expect(await rings('sleeper')).toBe(false);
    await setEveryone(true);
  });
});
