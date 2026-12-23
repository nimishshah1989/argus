// ADR 0276 rules 5 and 6 (step c): a filed PM report is signed by the maintenance supervisor, taken back by
// production (the handover) and reviewed with remarks, each place once by one person from their own login, and it
// prints as the plant's form CE-MTN-F-10. Made-up plant, machines, people and points.
import { withTenant } from '@uptimo/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { raisePlannedTicket } from '../src/modules/tickets/index.js';
import { A, SEG_A, startFixture, type Fixture, type Res } from './plant-settings-fixture.js';

const HOST = 'plant-a.localhost';

/** Two sections of the form: two ticks and two readings, nothing mandatory. */
const CHECKLIST = [
  {
    id: '1',
    kind: 'tick',
    point: 1,
    label: 'Check the lubrication oil level',
    section: 'Mechanical',
  },
  { id: '2', kind: 'tick', point: 2, section: 'Electrical' },
  {
    id: '3.bx',
    kind: 'reading',
    point: 3,
    metric: 'bx',
    label: 'Backlash X',
    unit: 'mm',
    section: 'Mechanical',
    min: 0,
    max: 0.02,
  },
  {
    id: '3.sr',
    kind: 'reading',
    point: 3,
    metric: 'sr',
    label: 'Spindle run out',
    unit: 'mm',
    section: 'Mechanical',
    max: 0.01,
  },
];

let f: Fixture;
let keyCounter = 0;
let codeCounter = 0;

function post(url: string, token: string, payload: object): Promise<Res> {
  keyCounter += 1;
  return f.app.inject({
    method: 'POST',
    url,
    headers: {
      host: HOST,
      'content-type': 'application/json',
      authorization: `Bearer ${token}`,
      'idempotency-key': `pmk-${keyCounter}`,
    },
    payload,
  });
}

async function machine(category: string | null = null): Promise<{ id: string; code: string }> {
  codeCounter += 1;
  const code = `CK-${String(codeCounter).padStart(2, '0')}`;
  const row = await f.admin.query(
    "INSERT INTO machine (tenant_id, code, segment_id, category, cell) VALUES ($1, $2, $3, $4, 'Cell 1') RETURNING id",
    [A, code, SEG_A, category],
  );
  return { id: row.rows[0].id as string, code };
}

async function plan(fields: {
  machineId?: string;
  category?: string;
  checklist?: unknown[];
  active?: boolean;
}): Promise<string> {
  const row = await f.admin.query(
    `INSERT INTO pm_plan (tenant_id, machine_id, category, title, interval_days, checklist, active)
     VALUES ($1, $2, $3, 'Preventive maintenance', 182, $4, $5) RETURNING id`,
    [
      A,
      fields.machineId ?? null,
      fields.category ?? null,
      JSON.stringify(fields.checklist ?? CHECKLIST),
      fields.active ?? true,
    ],
  );
  return row.rows[0].id as string;
}

/** A PM job on the machine, raised through the planned raise and started by the technician. */
async function pmJob(machineId: string): Promise<{ id: string; ref: string }> {
  const ticket = await withTenant(f.db.app, A, (client) =>
    raisePlannedTicket(client, {
      tenantId: A,
      machineId,
      channel: 'pm',
      problem: 'PM due: Preventive maintenance',
    }),
  );
  const started = await post(`/api/v1/tickets/${ticket.id}/start`, f.tokens.technician!, {});
  expect(started.statusCode, started.body).toBe(200);
  return ticket;
}

const close = (id: string, payload: object) =>
  post(`/api/v1/tickets/${id}/close`, f.tokens.head!, payload);
const detail = (id: string) => f.call('GET', `/api/v1/tickets/${id}`, f.tokens.head!);

const pmReport = (patch: Record<string, unknown> = {}) => ({
  pmReport: { total: 0, undone: [], readings: {}, comments: null, doneBy: null, ...patch },
});
const pmBody = (patch: Record<string, unknown> = {}) => ({
  kind: 'report',
  at: new Date().toISOString(),
  report: pmReport(patch),
});

async function stored(id: string): Promise<Record<string, unknown> | null | undefined> {
  const row = (
    await f.admin.query('SELECT pm_report FROM breakdown_report WHERE ticket_id = $1', [id])
  ).rows[0];
  return row?.pm_report as Record<string, unknown> | null | undefined;
}

/** A machine with its own plan and an open, started PM job. */
async function jobWith(checklist: unknown[] = CHECKLIST) {
  const m = await machine();
  const planId = await plan({ machineId: m.id, checklist });
  const job = await pmJob(m.id);
  return { machine: m, planId, ...job };
}

beforeAll(async () => {
  f = await startFixture();
}, 180_000);

afterAll(async () => f.stop());

const sign = (id: string, role: string, payload: object) =>
  f.call('POST', `/api/v1/tickets/${id}/pm-signoff`, f.tokens[role]!, payload);
const pdf = (id: string, role = 'head') =>
  f.call('GET', `/api/v1/tickets/${id}/pm-pdf`, f.tokens[role]!);

/** A PM job filed with point 2 not done and one reading. */
async function filedJob() {
  const job = await jobWith();
  const closed = await close(
    job.id,
    pmBody({ undone: ['2'], readings: { '3.bx': 0.012 }, undoneReason: 'Spare not in stock' }),
  );
  expect(closed.statusCode, closed.body).toBe(200);
  return job;
}

describe('signing a filed PM report (ADR 0276 rule 5)', () => {
  it('takes maintenance, then production, then the review, each once, and shows what this login may sign', async () => {
    const job = await filedJob();
    // The head may sign maintenance; the review waits until production has taken the machine back.
    expect((await detail(job.id)).json().pmSignable).toEqual(['maintenance']);

    const early = await sign(job.id, 'operator', { as: 'production' });
    expect(early.statusCode, early.body).toBe(409);
    expect((await sign(job.id, 'plant_head', { as: 'review' })).statusCode).toBe(409);

    const maint = await sign(job.id, 'supervisor', { as: 'maintenance' });
    expect(maint.statusCode, maint.body).toBe(200);
    expect(maint.json().signoffs.maintenance).toMatchObject({ name: 'plant-a supervisor' });
    // The same person cannot also take the machine back for production.
    expect((await sign(job.id, 'supervisor', { as: 'production' })).statusCode).toBe(409);
    expect((await sign(job.id, 'head', { as: 'maintenance' })).statusCode).toBe(409);

    // A shared floor phone is many people under one name: it cannot sign, though an operator's own login can.
    expect((await sign(job.id, 'shared-operator', { as: 'production' })).statusCode).toBe(403);
    expect((await sign(job.id, 'operator', { as: 'production' })).statusCode).toBe(200);
    expect((await detail(job.id)).json().pmSignable).toEqual(['review']);
    const review = await sign(job.id, 'plant_head', {
      as: 'review',
      remarks: ' Watch the way covers ',
    });
    expect(review.statusCode, review.body).toBe(200);
    expect(await stored(job.id)).toMatchObject({
      undone: ['2'],
      signoffs: {
        maintenance: { name: 'plant-a supervisor' },
        production: { name: 'plant-a operator' },
        review: { name: 'plant-a plant_head', remarks: 'Watch the way covers' },
      },
    });
    expect((await detail(job.id)).json().pmSignable).toEqual([]);
  });

  it("refuses a place that is not the login's, an open job, a job that is not a PM, and a body it does not know", async () => {
    const job = await filedJob();
    expect((await sign(job.id, 'technician', { as: 'maintenance' })).statusCode).toBe(403);
    expect((await sign(job.id, 'operator', { as: 'review' })).statusCode).toBe(403);
    expect((await sign(job.id, 'head', { as: 'signed' })).statusCode).toBe(422);
    const open = await jobWith();
    expect((await sign(open.id, 'head', { as: 'review' })).statusCode).toBe(409);
    expect(
      (await sign('00000000-0000-4000-8000-000000000000', 'head', { as: 'review' })).statusCode,
    ).toBe(404);
    const m = await machine();
    const inspection = await withTenant(f.db.app, A, (client) =>
      raisePlannedTicket(client, {
        tenantId: A,
        machineId: m.id,
        channel: 'inspection',
        problem: 'Inspection due',
      }),
    );
    expect((await sign(inspection.id, 'head', { as: 'review' })).statusCode).toBe(409);
    // A close cannot carry signatures: the server writes them.
    const smuggled = await jobWith();
    const closed = await close(
      smuggled.id,
      pmBody({
        readings: { '3.bx': 0.01 },
        signoffs: { review: { personId: A, name: 'x', at: new Date().toISOString() } },
      }),
    );
    expect(closed.statusCode, closed.body).toBe(200);
    expect(await stored(smuggled.id)).toMatchObject({ signoffs: {} });
  });

  it('never lets the one who signed for maintenance review it; the plant head or the admin reviews instead', async () => {
    const job = await filedJob();
    expect((await sign(job.id, 'head', { as: 'maintenance' })).statusCode).toBe(200);
    expect((await sign(job.id, 'operator', { as: 'production' })).statusCode).toBe(200);
    expect((await detail(job.id)).json().pmSignable).toEqual([]);
    expect((await sign(job.id, 'head', { as: 'review' })).statusCode).toBe(409);
    expect((await sign(job.id, 'plant_head', { as: 'review' })).statusCode).toBe(200);
  });

  it('never lets the one who took the machine back review it (roles check, 23 Dec)', async () => {
    const job = await filedJob();
    expect((await sign(job.id, 'supervisor', { as: 'maintenance' })).statusCode).toBe(200);
    expect((await sign(job.id, 'plant_head', { as: 'production' })).statusCode).toBe(200);
    const own = await sign(job.id, 'plant_head', { as: 'review' });
    expect(own.statusCode).toBe(409);
    expect((await sign(job.id, 'head', { as: 'review' })).statusCode).toBe(200);
  });

  it('leaves a report filed before sign-off was in the app unsigned, with no places to sign', async () => {
    const job = await filedJob();
    await f.admin.query(
      "UPDATE breakdown_report SET pm_report = pm_report - 'signoffs' WHERE ticket_id = $1",
      [job.id],
    );
    expect((await detail(job.id)).json().pmSignable).toEqual([]);
    expect((await sign(job.id, 'supervisor', { as: 'maintenance' })).statusCode).toBe(409);
  });
});

describe('the PM report PDF, form CE-MTN-F-10 (ADR 0276 rule 6)', () => {
  it('prints a filed report for those who read PM dates and refuses one with no report', async () => {
    const job = await filedJob();
    const res = await pdf(job.id);
    expect(res.statusCode, res.body.slice(0, 200)).toBe(200);
    expect(res.headers['content-type']).toContain('application/pdf');
    expect(res.headers['content-disposition']).toMatch(/PM_CK-\d+_\d{4}-\d{2}-\d{2}\.pdf/);
    expect((await pdf(job.id, 'operator')).statusCode).toBe(403);
    const open = await jobWith();
    expect((await pdf(open.id)).statusCode).toBe(409);
    expect((await pdf('00000000-0000-4000-8000-000000000000')).statusCode).toBe(404);
  }, 60_000);
});
