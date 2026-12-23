// ADR 0097: what a PM checklist asks of the close. A mandatory point left out refuses the close (and the late
// report, and a mark-done close); the server works out which readings are outside their limits and records them;
// `followUp` raises exactly one follow-up task, in the close's own transaction, whose text names each reading with
// its value and its limits. The checklist is the one the plant module resolves: the plan's own, else its type's.
import { withTenant } from '@uptimo/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { raisePlannedTicket } from '../src/modules/tickets/index.js';
import { A, SEG_A, startFixture, type Fixture, type Res } from './plant-settings-fixture.js';

const HOST = 'plant-a.localhost';

/** Two ticks and two readings: one of each is mandatory, both readings have limits. */
const CHECKLIST = [
  { id: '1', kind: 'tick', point: 1, label: 'Check the lubrication oil level', mandatory: true },
  { id: '2', kind: 'tick', point: 2 },
  {
    id: '3.bx',
    kind: 'reading',
    point: 3,
    metric: 'bx',
    label: 'Backlash X',
    unit: 'mm',
    mandatory: true,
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
    max: 0.01,
  },
];
/** The same points with nothing mandatory. */
const OPTIONAL = CHECKLIST.map(({ mandatory: _mandatory, ...item }) => item);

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

/** The follow-up tasks of a job: its child tickets. */
const children = async (id: string) =>
  (
    await f.admin.query(
      `SELECT id, ref, problem, status, kind, work_type, machine_snapshot, task_reason, raised_channel
         FROM ticket WHERE parent_id = $1 ORDER BY ref`,
      [id],
    )
  ).rows as Array<Record<string, unknown>>;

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

describe('a mandatory point (ADR 0097)', () => {
  it('refuses a close that leaves a mandatory tick undone, naming it, and writes nothing', async () => {
    const job = await jobWith();
    const refused = await close(job.id, pmBody({ undone: ['1'], readings: { '3.bx': 0.01 } }));
    expect(refused.statusCode, refused.body).toBe(422);
    expect(errorOf(refused)).toMatchObject({ code: 'validation', field: 'undone' });
    expect(errorOf(refused).message).toContain('Point 1: Check the lubrication oil level');
    expect(errorOf(refused).message).not.toContain('Backlash X');
    expect(await statusOf(job.id)).toBe('working');
    expect(await stored(job.id)).toBeUndefined();
    const planRow = await f.admin.query('SELECT last_done_on FROM pm_plan WHERE id = $1', [
      job.planId,
    ]);
    expect(planRow.rows[0].last_done_on).toBeNull();
  });

  it('refuses a close with a mandatory reading missing', async () => {
    const job = await jobWith();
    const refused = await close(job.id, pmBody({ readings: { '3.sr': 0.005 } }));
    expect(refused.statusCode, refused.body).toBe(422);
    expect(errorOf(refused)).toMatchObject({ code: 'validation', field: 'readings' });
    expect(errorOf(refused).message).toContain('Point 3: Backlash X');
    expect(await statusOf(job.id)).toBe('working');
  });

  it('names every missing point in the one refusal', async () => {
    const job = await jobWith();
    const refused = await close(job.id, pmBody({ undone: ['1', '2'] }));
    expect(refused.statusCode, refused.body).toBe(422);
    expect(errorOf(refused).message).toBe(
      'These points must be done before the PM is closed: Point 1: Check the lubrication oil level; Point 3: Backlash X',
    );
  });

  it('closes when every mandatory point is done, whatever else is left', async () => {
    const job = await jobWith();
    const closed = await close(job.id, pmBody({ undone: ['2'], readings: { '3.bx': 0.02 } }));
    expect(closed.statusCode, closed.body).toBe(200);
    expect(await statusOf(job.id)).toBe('closed');
    const report = await stored(job.id);
    expect(report).toMatchObject({ total: 2, undone: ['2'], readings: { '3.bx': 0.02 } });
    // A limit is inside itself, so nothing is out; the key is left out when there is nothing to list.
    expect(report).not.toHaveProperty('outOfLimit');
    expect(await children(job.id)).toEqual([]);
  });

  it('refuses a mark-done close while the checklist has a mandatory point', async () => {
    const job = await jobWith();
    for (const kind of ['done', 'no_report']) {
      const refused = await close(job.id, { kind, note: 'Done on the floor' });
      expect(refused.statusCode, `${kind} ${refused.body}`).toBe(422);
      expect(errorOf(refused)).toMatchObject({ code: 'validation', field: 'report.pmReport' });
    }
    // A complete report that the close would not store is the same door.
    const unstored = await close(job.id, {
      kind: 'done',
      report: pmReport({ readings: { '3.bx': 0.01 } }),
    });
    expect(unstored.statusCode, unstored.body).toBe(422);
    expect(await statusOf(job.id)).toBe('working');
  });

  it('allows a mark-done close when no point is mandatory', async () => {
    const job = await jobWith(OPTIONAL);
    const closed = await close(job.id, { kind: 'done', note: 'Done on the floor' });
    expect(closed.statusCode, closed.body).toBe(200);
    expect(await stored(job.id)).toBeUndefined();
  });
});

describe('the points a report was filed on', () => {
  it('stay as they were when the checklist changes later, and are never taken from a client', async () => {
    const job = await jobWith();
    const smuggled = { title: 'Mine', items: [{ id: '9', kind: 'tick', point: 9 }] };
    const closed = await close(
      job.id,
      pmBody({ readings: { '3.bx': 0.01, '3.sr': 0.005 }, asked: smuggled }),
    );
    expect(closed.statusCode, closed.body).toBe(200);
    const reworded = [{ id: '1', kind: 'tick', point: 1, label: 'Something else' }];
    await f.admin.query('UPDATE pm_plan SET checklist = $2, title = $3 WHERE id = $1', [
      job.planId,
      JSON.stringify(reworded),
      'Renamed',
    ]);
    const filed = (await detail(job.id)).json();
    expect(filed.pmPlan).toMatchObject({ title: 'Preventive maintenance', checklist: CHECKLIST });
    expect(filed.report.pmReport.asked.items).toEqual(CHECKLIST);

    // a report from before the points were kept with it still reads the list as it is now
    await f.admin.query(
      "UPDATE breakdown_report SET pm_report = pm_report - 'asked' WHERE ticket_id = $1",
      [job.id],
    );
    expect((await detail(job.id)).json().pmPlan).toMatchObject({
      title: 'Renamed',
      checklist: reworded,
    });
  });
});

describe('a reading out of limit (ADR 0097)', () => {
  it('is recorded on the report by the server, and raises nothing unless asked', async () => {
    const job = await jobWith();
    const closed = await close(
      job.id,
      pmBody({
        readings: { '3.bx': 0.05, '3.sr': 0.005 },
        // What a client says about limits and tasks is never taken.
        outOfLimit: ['3.sr'],
        followUpTicketId: '10000000-0000-4000-8000-000000000009',
        followUpRef: 'WR-999',
      }),
    );
    expect(closed.statusCode, closed.body).toBe(200);
    expect(closed.json().task).toBeUndefined();
    expect(await stored(job.id)).toEqual({
      total: 2,
      undone: [],
      readings: { '3.bx': 0.05, '3.sr': 0.005 },
      comments: null,
      doneBy: expect.any(String),
      planId: job.planId,
      outOfLimit: ['3.bx'],
      signoffs: {},
      asked: { title: 'Preventive maintenance', items: CHECKLIST },
    });
    expect(await children(job.id)).toEqual([]);
    expect((await detail(job.id)).json().report.pmReport.outOfLimit).toEqual(['3.bx']);
  });

  it('raises exactly one follow-up task on followUp, naming the reading, its value and its limits', async () => {
    const job = await jobWith();
    const closed = await close(
      job.id,
      pmBody({ readings: { '3.bx': 0.05, '3.sr': 0.03 }, followUp: true }),
    );
    expect(closed.statusCode, closed.body).toBe(200);

    const tasks = await children(job.id);
    expect(tasks).toHaveLength(1);
    const task = tasks[0]!;
    expect(task.problem).toBe(
      `PM ${job.ref} on ${job.machine.code}: readings out of limit. ` +
        'Backlash X 0.05 mm (limit 0 to 0.02 mm); Spindle run out 0.03 mm (limit up to 0.01 mm).',
    );
    expect(task).toMatchObject({
      status: 'open',
      kind: 'general',
      work_type: 'Pending task',
      // A task names its machine the way every follow-up task does: on its snapshot.
      machine_snapshot: { id: job.machine.id, code: job.machine.code },
      task_reason: null,
    });
    // It is a task, not a second PM job.
    expect(task.raised_channel).not.toBe('pm');
    expect(String(task.ref)).toMatch(/^WR-/);

    // The close's reply, the stored report and the job's detail all name the same task.
    expect(closed.json().task).toEqual({ id: task.id, ref: task.ref });
    const report = await stored(job.id);
    expect(report).toMatchObject({
      outOfLimit: ['3.bx', '3.sr'],
      followUpTicketId: task.id,
      followUpRef: task.ref,
    });
    expect(report).not.toHaveProperty('followUp');
    const after = (await detail(job.id)).json();
    expect(after.report.pmReport).toMatchObject({
      followUpTicketId: task.id,
      followUpRef: task.ref,
    });
    expect(after.tasks.map((row: { id: string }) => row.id)).toEqual([task.id]);
    const taskDetail = (await detail(task.id as string)).json();
    // ADR 0276: the close filed the report, so the job now has its PM number.
    expect(after.ticket.ref).toMatch(/^PM-\d+$/);
    expect(taskDetail.parent).toEqual({ id: job.id, ref: after.ticket.ref });

    // The job's history says a task was left, once.
    const lines = await f.admin.query(
      "SELECT payload FROM ticket_event WHERE ticket_id = $1 AND type = 'task'",
      [job.id],
    );
    expect(lines.rows).toHaveLength(1);
    expect(lines.rows[0].payload.task).toMatchObject({ id: task.id, stage: 'left' });
  });

  it('refuses followUp when nothing is out of limit, and writes nothing', async () => {
    const job = await jobWith();
    const refused = await close(job.id, pmBody({ readings: { '3.bx': 0.01 }, followUp: true }));
    expect(refused.statusCode, refused.body).toBe(422);
    expect(errorOf(refused)).toMatchObject({ code: 'validation', field: 'followUp' });
    expect(await statusOf(job.id)).toBe('working');
    expect(await stored(job.id)).toBeUndefined();
    expect(await children(job.id)).toEqual([]);

    // The same close without the request goes through, and `followUp: false` asks for nothing.
    const closed = await close(job.id, pmBody({ readings: { '3.bx': 0.01 }, followUp: false }));
    expect(closed.statusCode, closed.body).toBe(200);
    expect(await children(job.id)).toEqual([]);
  });
});

describe('the late report of a PM job (ADR 0097)', () => {
  const lateReport = (id: string, patch: Record<string, unknown>) =>
    post(`/api/v1/tickets/${id}/report`, f.tokens.head!, { report: pmReport(patch) });

  it('is held to the mandatory points and raises its one follow-up task', async () => {
    // Closed without a report while nothing was mandatory; the head marks the points mandatory afterwards.
    const job = await jobWith(OPTIONAL);
    const closed = await close(job.id, { kind: 'no_report' });
    expect(closed.statusCode, closed.body).toBe(200);
    await f.admin.query('UPDATE pm_plan SET checklist = $2 WHERE id = $1', [
      job.planId,
      JSON.stringify(CHECKLIST),
    ]);

    const refused = await lateReport(job.id, { undone: ['1'], readings: { '3.bx': 0.01 } });
    expect(refused.statusCode, refused.body).toBe(422);
    expect(errorOf(refused).message).toContain('Point 1');

    const reported = await lateReport(job.id, { readings: { '3.bx': 0.09 }, followUp: true });
    expect(reported.statusCode, reported.body).toBe(200);
    const tasks = await children(job.id);
    expect(tasks).toHaveLength(1);
    expect(tasks[0]!.problem).toContain('Backlash X 0.09 mm (limit 0 to 0.02 mm)');
    expect(await stored(job.id)).toMatchObject({
      outOfLimit: ['3.bx'],
      followUpTicketId: tasks[0]!.id,
    });
  });
});

describe('the checklist a job uses (ADR 0097)', () => {
  const TYPE_LIST = [
    { id: '1', kind: 'tick', point: 1, label: 'Clean the coolant tank', mandatory: true },
    { id: '2', kind: 'tick', point: 2 },
  ];

  it('is the machine plan’s own list when it has points', async () => {
    const m = await machine('Type A');
    await plan({ category: 'Type A', checklist: TYPE_LIST });
    const planId = await plan({ machineId: m.id, checklist: OPTIONAL });
    const job = await pmJob(m.id);
    expect((await detail(job.id)).json().pmPlan).toMatchObject({ id: planId, checklist: OPTIONAL });
    // The type's mandatory point is not this job's: a mark-done close goes through.
    expect((await close(job.id, { kind: 'done' })).statusCode).toBe(200);
  });

  it('is the machine type’s list when the machine plan has none, on the screen and at the close', async () => {
    const m = await machine('Type B');
    await plan({ category: 'Type B', checklist: TYPE_LIST });
    const planId = await plan({ machineId: m.id, checklist: [] });
    const job = await pmJob(m.id);

    // The job still runs under the machine's own plan; only the list is the type's.
    expect((await detail(job.id)).json().pmPlan).toMatchObject({
      id: planId,
      machineId: m.id,
      checklist: TYPE_LIST,
    });
    const refused = await close(job.id, pmBody({ undone: ['1'] }));
    expect(refused.statusCode, refused.body).toBe(422);
    expect(errorOf(refused).message).toContain('Point 1: Clean the coolant tank');
    expect((await close(job.id, { kind: 'done' })).statusCode).toBe(422);

    const closed = await close(job.id, pmBody({ undone: ['2'] }));
    expect(closed.statusCode, closed.body).toBe(200);
    expect(await stored(job.id)).toMatchObject({ total: 2, undone: ['2'], planId });
  });

  it('is empty when neither the machine plan nor its type has points', async () => {
    const m = await machine('Type C');
    await plan({ category: 'Type C', checklist: TYPE_LIST, active: false });
    const planId = await plan({ machineId: m.id, checklist: [] });
    const job = await pmJob(m.id);
    expect((await detail(job.id)).json().pmPlan).toMatchObject({ id: planId, checklist: [] });
    const closed = await close(job.id, pmBody());
    expect(closed.statusCode, closed.body).toBe(200);
    expect(await stored(job.id)).toMatchObject({ total: 0, undone: [], planId });
  });
});
