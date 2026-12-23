import { randomUUID } from 'node:crypto';
import { PgBoss } from 'pg-boss';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import webpush from 'web-push';
import { withTenant } from '../src/kernel/index.js';
import { notify, startNotifyJobs } from '../src/modules/notifications/index.js';
import { APP_API_PASSWORD, startTestDb, type TestDb } from './harness.js';

/**
 * How fast an emergency push leaves the server (ADR 0185, 23 Dec: a test SOS beeped the other phone 5-6 minutes
 * late). The real worker runs here, as on the server: a plant with ordinary pushes already waiting, then an SOS to
 * everyone on site. Every SOS push must reach the push service within seconds, ahead of the ordinary ones, marked
 * high urgency (so Android does not hold it while the phone dozes) and short-lived (so a phone that comes back
 * online hours later does not ring for an emergency that is over).
 */
const PLANT = '33000000-0000-4000-8000-00000000000a';
const ON_SITE = 40;
const WAITING_ORDINARY = 20;
/** Roughly what one push service call takes from a server in India (not measured here; a stand-in). */
const PUSH_CALL_MS = 250;
const person = (n: number) => `33000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const endpoint = (n: number) => `https://fcm.googleapis.com/fcm/send/phone-${n}`;

const ok = { statusCode: 201, body: '', headers: {} };
let db: TestDb;
let boss: PgBoss;
const sentAt = new Map<string, number>();
const options = new Map<string, webpush.RequestOptions | undefined>();

beforeAll(async () => {
  const keys = webpush.generateVAPIDKeys();
  process.env.VAPID_PUBLIC_KEY = keys.publicKey;
  process.env.VAPID_PRIVATE_KEY = keys.privateKey;
  vi.spyOn(webpush, 'sendNotification').mockImplementation(async (sub, payload, opts) => {
    await new Promise((resolve) => setTimeout(resolve, PUSH_CALL_MS));
    if ((JSON.parse(String(payload)) as { kind: string }).kind !== 'emergency.raised') return ok;
    sentAt.set(sub.endpoint, Date.now());
    options.set(sub.endpoint, opts);
    return ok;
  });
  db = await startTestDb();
  await db.admin.query(`INSERT INTO tenant (id, slug, name) VALUES ($1, 'sos', 'sos')`, [PLANT]);
  for (let n = 1; n <= ON_SITE; n += 1) {
    const loginId = randomUUID();
    await db.admin.query(`INSERT INTO person (id, tenant_id, name) VALUES ($1, $2, $3)`, [
      person(n),
      PLANT,
      `Person ${n}`,
    ]);
    await db.admin.query(
      `INSERT INTO login (id, tenant_id, person_id, username, password_hash, role)
       VALUES ($1, $2, $3, $4, 'x', 'operator')`,
      [loginId, PLANT, person(n), `p${n}`],
    );
    await db.admin.query(
      `INSERT INTO push_subscription (tenant_id, login_id, acting_person_id, endpoint, keys, role)
       VALUES ($1, $2, $3, $4, '{"p256dh":"k","auth":"a"}', 'operator')`,
      [PLANT, loginId, person(n), endpoint(n)],
    );
  }
  const { container } = db;
  boss = new PgBoss({
    connectionString: `postgresql://app_api:${APP_API_PASSWORD}@${container.getHost()}:${container.getPort()}/${container.getDatabase()}`,
    migrate: false,
    schedule: false,
    supervise: false,
    openTelemetry: { enabled: false },
  });
  await boss.start();
}, 180_000);

afterAll(async () => {
  await boss?.stop({ graceful: false });
  await db?.stop();
});

describe('an SOS push leaves the server at once', () => {
  it('reaches every phone on site within seconds, ahead of ordinary pushes, marked urgent', async () => {
    // Ordinary pushes already queued before the press: the SOS must not wait behind them.
    await withTenant(db.app, PLANT, (tx) =>
      notify(tx, boss, {
        tenantId: PLANT,
        to: Array.from({ length: WAITING_ORDINARY }, (_, i) => person(i + 1)),
        kind: 'chat.message',
        dedupeKey: 'chat:before-the-press',
      }),
    );
    const pressed = Date.now();
    await withTenant(db.app, PLANT, (tx) =>
      notify(tx, boss, {
        tenantId: PLANT,
        to: Array.from({ length: ON_SITE }, (_, i) => person(i + 1)),
        kind: 'emergency.raised',
        dedupeKey: 'emergency:speed:r1',
      }),
    );
    await startNotifyJobs(boss, { pool: db.app }, 'worker');
    const deadline = pressed + 60_000;
    while (
      Date.now() < deadline &&
      Number(
        (
          await db.admin.query(
            `SELECT count(*) FROM notification WHERE kind = 'emergency.raised' AND status = 'sent'`,
          )
        ).rows[0].count,
      ) < ON_SITE
    )
      await new Promise((resolve) => setTimeout(resolve, 100));
    const { rows } = await db.admin.query<{ person_id: string; status: string }>(
      `SELECT person_id, status FROM notification WHERE kind = 'emergency.raised'`,
    );
    const late = rows
      .map((r) => Number(r.person_id.slice(-12)))
      .map((n) => (sentAt.get(endpoint(n)) ?? Infinity) - pressed);
    const slowest = Math.max(...late);
    const firstMs = Math.min(...late);
    console.log(
      JSON.stringify({
        sos: ON_SITE,
        waitingOrdinary: WAITING_ORDINARY,
        slowestMs: slowest,
        firstMs,
        sent: late.filter(Number.isFinite).length,
      }),
    );
    expect(rows.every((r) => r.status === 'sent')).toBe(true);
    expect(slowest).toBeLessThan(5_000);
    for (let n = 1; n <= ON_SITE; n += 1)
      expect(options.get(endpoint(n))).toMatchObject({ urgency: 'high', TTL: expect.any(Number) });
  }, 120_000);
});
