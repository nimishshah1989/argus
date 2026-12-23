import { randomUUID } from 'node:crypto';
import { hash } from '@node-rs/argon2';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import { startTestDb, type TestDb } from './harness.js';

/**
 * Bug sweep 22 Dec: a work clock left running over 12 h is named on the ticket PDF's "Who worked" line, as on the
 * screens and in the WhatsApp text; the stored minutes stay as they are. The PDF's HTML is caught before Chromium.
 */
const { pages } = vi.hoisted(() => ({ pages: [] as string[] }));
vi.mock('../src/modules/reports/pdf.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/modules/reports/pdf.js')>();
  return {
    ...actual,
    renderPdf: (html: string) => {
      pages.push(html);
      return Promise.resolve(Buffer.from('%PDF-1.4 test'));
    },
  };
});

const TENANT = randomUUID();
const PASSWORD = 'correct-horse-battery';
const A = randomUUID();
const B = randomUUID();
let db: TestDb;
let app: Awaited<ReturnType<typeof buildApp>>;
let token = '';
let tokenB = '';
let keys = 0;
let ticketId = '';

const call = (method: 'POST' | 'GET', url: string, payload?: object, as: string = token) => {
  keys += 1;
  return app.inject({
    method,
    url,
    headers: {
      host: 'cosmos.localhost',
      authorization: `Bearer ${as}`,
      ...(method === 'POST'
        ? { 'content-type': 'application/json', 'idempotency-key': `clock-${keys}` }
        : {}),
    },
    ...(payload ? { payload } : {}),
  });
};
const at = (iso: string) => vi.setSystemTime(new Date(iso));

async function seed(): Promise<string> {
  const segment = randomUUID();
  const machineId = randomUUID();
  const q = (sql: string, values: unknown[]) => db.admin.query(sql, values);
  await q("INSERT INTO tenant (id, slug, name) VALUES ($1, 'cosmos', 'Cosmos')", [TENANT]);
  await q(
    "INSERT INTO segment (id, tenant_id, code, name, sort) VALUES ($1, $2, 'CNC', 'CNC', 0)",
    [segment, TENANT],
  );
  await q(
    "INSERT INTO machine (id, tenant_id, code, segment_id, category, cell) VALUES ($1, $2, 'VC-01', $3, 'VMC', 'C')",
    [machineId, TENANT, segment],
  );
  await q(
    `INSERT INTO person (id, tenant_id, name, team, title) VALUES
     ($1, $3, 'Person A', 'maintenance', 'Technician'), ($2, $3, 'Person B', 'maintenance', 'Technician')`,
    [A, B, TENANT],
  );
  await q("INSERT INTO ref_counter (tenant_id, prefix, next_value) VALUES ($1, 'BD', 550)", [
    TENANT,
  ]);
  await q(
    `INSERT INTO shift (tenant_id, code, name, starts_at, ends_at, crosses_midnight) VALUES
     ($1, '1', 'Shift 1', '00:00', '23:59', false)`,
    [TENANT],
  );
  const passwordHash = await hash(PASSWORD, {
    algorithm: 2,
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1,
  });
  await q(
    `INSERT INTO login (tenant_id, person_id, username, password_hash, role, shared) VALUES
     ($1, $2, 'a', $4, 'supervisor', false), ($1, $3, 'b', $4, 'technician', false)`,
    [TENANT, A, B, passwordHash],
  );
  return machineId;
}

beforeAll(async () => {
  db = await startTestDb();
  const machineId = await seed();
  app = await buildApp({ pool: db.app, logger: false, rateLimitMax: 100000 });
  const login = async (username: string) =>
    (
      await app.inject({
        method: 'POST',
        url: '/api/v1/auth/login',
        headers: { host: 'cosmos.localhost', 'content-type': 'application/json' },
        payload: { username, password: PASSWORD },
      })
    ).json().token as string;
  token = await login('a');
  tokenB = await login('b');
  vi.useFakeTimers({ toFake: ['Date'] });
  at('2026-12-22T14:38:00Z');
  ticketId = (await call('POST', '/api/v1/tickets', { machineId, problem: 'Spindle noise' })).json()
    .ticket.id as string;
  at('2026-12-22T14:44:00Z');
  expect(
    (await call('POST', `/api/v1/tickets/${ticketId}/start`, { personId: A })).statusCode,
  ).toBeLessThan(300);
  // B joins the next morning: A's clock has run all night, B's has not.
  at('2026-12-23T16:00:00Z');
  const join = await call(
    'POST',
    `/api/v1/tickets/${ticketId}/join`,
    { personId: B, role: 'support' },
    tokenB,
  );
  expect(join.statusCode, join.body).toBeLessThan(300);
  at('2026-12-23T16:30:00Z');
  const close = await call('POST', `/api/v1/tickets/${ticketId}/close`, {
    personId: A,
    kind: 'report',
    report: {
      problem: 'Spindle noise',
      observedBy: 'Operator',
      correctiveAction: 'Replaced the bearing',
      doneByPersonIds: [A],
      supportedByPersonIds: [B],
      downtimeMin: 92,
      responseMin: 6,
      repairMin: 46,
      breakdownCategory: 'M',
      maintCode: 'SP',
      spareUsed: '6205 bearing',
      rootCause: 'Wear',
      date: '2026-12-23',
      shiftCode: '1',
    },
  });
  expect(close.statusCode, close.body).toBeLessThan(300);
}, 240_000);

afterAll(async () => {
  vi.useRealTimers();
  await app.close();
  await db.stop();
});

describe('the ticket PDF names a clock left running', () => {
  it('beside the person whose clock ran over 12 h only, with their minutes as stored', async () => {
    const res = await call('GET', `/api/v1/tickets/${ticketId}/pdf`);
    expect(res.statusCode).toBe(200);
    const html = pages.at(-1) ?? '';
    expect(html).toMatch(
      /Who worked.*Person A \(Lead\) 1 d 1 h(?: \d+ min)?, includes a clock left running over 12 h; Person B \(Support\) 30 min/s,
    );
  });
});
