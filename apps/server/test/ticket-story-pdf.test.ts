import { randomUUID } from 'node:crypto';
import { hash } from '@node-rs/argon2';
import { historyLines, type HistoryEvent } from '@uptimo/shared';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import { startTestDb, type TestDb } from './harness.js';

/**
 * Bhaven's demo notes D1 and D2 (ADR 0297): the ticket PDF prints the whole work history, and it is the same lines the
 * WhatsApp message builds from the ticket's detail reply, so the two agree. The PDF's HTML is caught before Chromium.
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
let machineId = '';
let keys = 0;

type Res = Awaited<ReturnType<typeof app.inject>>;
let tokenB = '';
const call = (
  method: 'POST' | 'GET',
  url: string,
  payload?: object,
  as: string = token,
): Promise<Res> => {
  keys += 1;
  return app.inject({
    method,
    url,
    headers: {
      host: 'cosmos.localhost',
      authorization: `Bearer ${as}`,
      ...(method === 'POST'
        ? { 'content-type': 'application/json', 'idempotency-key': `story-${keys}` }
        : {}),
    },
    ...(payload ? { payload } : {}),
  });
};
const at = (iso: string) => vi.setSystemTime(new Date(iso));
const esc = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

async function seed(): Promise<void> {
  const segment = randomUUID();
  machineId = randomUUID();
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
  await q(
    "INSERT INTO list_item (tenant_id, list, code, label, pauses_sla) VALUES ($1, 'wait_reason', 'spare', 'Waiting for spare', false)",
    [TENANT],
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
}

let ticketId = '';

/** Raise, start, an update with a spare, a pause and a resume, B joins, then a close with a report. */
async function workTheTicket(): Promise<void> {
  const ok = async (res: Promise<Res>) => {
    const done = await res;
    expect(done.statusCode, done.body).toBeLessThan(300);
  };
  at('2026-12-22T14:38:00Z');
  ticketId = (await call('POST', '/api/v1/tickets', { machineId, problem: 'Spindle noise' })).json()
    .ticket.id as string;
  const on = (what: string) => `/api/v1/tickets/${ticketId}/${what}`;
  at('2026-12-22T14:44:00Z');
  await ok(call('POST', on('start'), { personId: A }));
  at('2026-12-22T14:50:00Z');
  await ok(
    call('POST', on('update'), {
      personId: A,
      text: 'Bearing worn',
      spare: '6205 bearing',
      expectedOn: '2026-12-24',
    }),
  );
  at('2026-12-22T14:55:00Z');
  await ok(
    call('POST', on('pause'), { personId: A, reasonCode: 'spare', note: 'Bearing on order' }),
  );
  at('2026-12-22T15:35:00Z');
  await ok(call('POST', on('resume'), { personId: A, note: 'Bearing came' }));
  at('2026-12-22T15:36:00Z');
  await ok(call('POST', on('join'), { personId: B, role: 'support' }, tokenB));
  at('2026-12-22T16:10:00Z');
  await ok(
    call('POST', on('close'), {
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
        date: '2026-12-22',
        shiftCode: '1',
      },
    }),
  );
}

beforeAll(async () => {
  db = await startTestDb();
  await seed();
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
  await workTheTicket();
  at('2026-12-22T16:20:00Z');
}, 240_000);

afterAll(async () => {
  vi.useRealTimers();
  await app.close();
  await db.stop();
});

describe('the ticket PDF carries the whole work history (D2)', () => {
  it('prints every step with its time and person, and who worked how long', async () => {
    const res = await call('GET', `/api/v1/tickets/${ticketId}/pdf`);
    expect(res.statusCode).toBe(200);
    const html = pages.at(-1) ?? '';
    expect(html).toContain('Work timeline');
    expect(html).toContain('<strong>Started</strong> - Person A');
    expect(html).toContain(
      '<strong>Update</strong> - Person A: Bearing worn · spare: 6205 bearing · expected 2026-12-24',
    );
    expect(html).toContain(
      '<strong>Paused</strong> - Person A: Waiting for spare: Bearing on order',
    );
    expect(html).toContain(
      '<strong>Resumed</strong> - Person A: after 40 min waiting · Bearing came',
    );
    expect(html).toContain('<strong>Joined</strong> - Person B');
    expect(html).toMatch(/Who worked.*Person A \(Lead\) \d+ (h \d+ )?min, Person B \(Support\)/s);
  });

  it('prints the same lines the WhatsApp message builds from the ticket reply (D1 and D2 agree)', async () => {
    const detail = (await call('GET', `/api/v1/tickets/${ticketId}`)).json() as {
      events: HistoryEvent[];
    };
    const update = detail.events.find((event) => event.type === 'update');
    expect(update).toMatchObject({ spare: '6205 bearing', expectedOn: '2026-12-24' });
    const lines = historyLines(detail.events, {
      names: { [A]: 'Person A', [B]: 'Person B' },
      reasonLabels: { spare: 'Waiting for spare' },
      timeZone: 'Asia/Kolkata',
    });
    await call('GET', `/api/v1/tickets/${ticketId}/pdf`);
    const html = pages.at(-1) ?? '';
    expect(lines.length).toBeGreaterThanOrEqual(7);
    for (const line of lines) {
      const said = `<strong>${esc(line.label)}</strong>${line.who ? ` - ${esc(line.who)}` : ''}${
        line.detail ? `: ${esc(line.detail)}` : ''
      }`;
      expect(html, line.label).toContain(`<span class="when">${esc(line.when)}</span>`);
      expect(html, line.label).toContain(said);
    }
  });
});
