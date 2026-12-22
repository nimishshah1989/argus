// ADR 0276 rule 4 (step b): a PM report is saved as it is filled, and the close keeps a note per point and a comment
// per section. A draft save never closes the job, is refused on a job that is not a PM or has ended, and is cleared
// when the report is filed. Made-up plant, machines and points.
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
const errorOf = (res: Res) => res.json().error as { code: string; message: string; field?: string };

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

const statusOf = async (id: string) =>
  (await f.admin.query('SELECT status FROM ticket WHERE id = $1', [id])).rows[0].status as string;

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

const save = (id: string, payload: object, role = 'technician') =>
  f.call('PUT', `/api/v1/tickets/${id}/pm-draft`, f.tokens[role]!, payload);

const DRAFT = {
  undone: ['2'],
  readings: { '3.bx': 0.012 },
  notes: { '1': 'Topped up half a litre' },
  sectionComments: { Mechanical: 'Way covers worn, watch next time' },
  comments: 'Panel fan noisy',
};

describe('a PM report saved as it is filled (ADR 0276)', () => {
  it('keeps the draft on the open job, with who saved it, and never closes it', async () => {
    const job = await jobWith();
    const saved = await save(job.id, DRAFT);
    expect(saved.statusCode, saved.body).toBe(200);
    expect(saved.json()).toMatchObject({ ...DRAFT, savedByPersonId: expect.any(String) });
    expect(await statusOf(job.id)).toBe('working');
    const read = await detail(job.id);
    expect(read.json().pmDraft).toMatchObject(DRAFT);

    // A second save replaces the first whole: a point ticked again leaves `undone`.
    expect((await save(job.id, { ...DRAFT, undone: [] })).statusCode).toBe(200);
    expect((await detail(job.id)).json().pmDraft.undone).toEqual([]);
  });

  it('is refused on a job that is not a PM, on an unknown job, and for a login that does not work on jobs', async () => {
    const m = await machine();
    const inspection = await withTenant(f.db.app, A, (client) =>
      raisePlannedTicket(client, {
        tenantId: A,
        machineId: m.id,
        channel: 'inspection',
        problem: 'Inspection due',
      }),
    );
    expect((await save(inspection.id, DRAFT)).statusCode).toBe(409);
    expect((await save('00000000-0000-4000-8000-000000000000', DRAFT)).statusCode).toBe(404);
    const job = await jobWith();
    expect((await save(job.id, DRAFT, 'operator')).statusCode).toBe(403);
    expect((await save(job.id, { ...DRAFT, notes: { '1': 'x'.repeat(501) } })).statusCode).toBe(
      422,
    );
  });

  it('files the notes and section comments with the report, clears the draft, and refuses one on no point', async () => {
    const job = await jobWith();
    expect((await save(job.id, DRAFT)).statusCode).toBe(200);
    const stray = await close(
      job.id,
      pmBody({ readings: { '3.bx': 0.012 }, notes: { '9': 'Not on the list' } }),
    );
    expect(stray.statusCode, stray.body).toBe(422);
    expect(errorOf(stray)).toMatchObject({ field: 'notes' });
    const noSection = await close(
      job.id,
      pmBody({ readings: { '3.bx': 0.012 }, sectionComments: { Hydraulics: 'None here' } }),
    );
    expect(errorOf(noSection)).toMatchObject({ field: 'sectionComments' });

    const closed = await close(
      job.id,
      pmBody({
        undone: ['2'],
        readings: { '3.bx': 0.012 },
        notes: { '1': 'Topped up half a litre', '3.bx': '  ' },
        sectionComments: { Mechanical: 'Way covers worn, watch next time' },
        undoneReason: ' Spare not in stock ',
      }),
    );
    expect(closed.statusCode, closed.body).toBe(200);
    expect(await stored(job.id)).toMatchObject({
      undone: ['2'],
      undoneReason: 'Spare not in stock',
      notes: { '1': 'Topped up half a litre' },
      sectionComments: { Mechanical: 'Way covers worn, watch next time' },
    });
    expect((await stored(job.id))?.notes).not.toHaveProperty('3.bx');
    expect((await detail(job.id)).json().pmDraft).toBeNull();
    expect((await save(job.id, DRAFT)).statusCode).toBe(409);
  });
});
