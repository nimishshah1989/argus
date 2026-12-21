// ADR 0098: the PM figures of a period, read from the planned dates. One plant with a PM done on time, one done
// late, one missed, two open and overdue (one past its tolerance with its job running), one still ahead and one
// cancelled; breakdowns 3, 10 and 20 days after three of the done PMs. Then who may read, and another plant.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addDays, pmFiguresReplySchema, type PmFiguresReply } from '@uptimo/shared';
import { A, SEG_A, startFixture, type Fixture, type Res } from './plant-settings-fixture.js';

const URL = '/api/v1/pm/figures';
const ZONE = 'Asia/Kolkata';

let f: Fixture;
let today = '';
const ago = (days: number): string => addDays(today, -days);
const machines: Record<string, string> = {};
const dates: Record<string, string> = {};

const figures = (from: string, to: string, role = 'head'): Promise<Res> =>
  f.call('GET', `${URL}?from=${from}&to=${to}`, f.tokens[role]!);

/** A machine of the cell with its own 36-day plan: a tolerance of 3 days. */
async function machine(code: string, cell = 'Cell 1'): Promise<void> {
  const row = await f.admin.query(
    'INSERT INTO machine (tenant_id, code, segment_id, cell) VALUES ($1, $2, $3, $4) RETURNING id',
    [A, code, SEG_A, cell],
  );
  machines[code] = row.rows[0].id as string;
}

/** One planned date written as the daily run and the moves would have left it. */
async function planned(
  code: string,
  plannedOn: string,
  state: string,
  extra: { doneOn?: string; ticketId?: string } = {},
): Promise<void> {
  const agreed = state === 'confirmed' || state === 'locked';
  const row = await f.admin.query(
    `INSERT INTO pm_occurrence (tenant_id, pm_plan_id, machine_id, planned_on, source, state, confirmed_at,
                                locked_at, done_on, ticket_id)
     SELECT $1, p.id, p.machine_id, $3, 'plan', $4, $5, $6, $7, $8
       FROM pm_plan p WHERE p.tenant_id = $1 AND p.machine_id = $2
     RETURNING id`,
    [
      A,
      machines[code],
      plannedOn,
      state,
      agreed ? new Date() : null,
      state === 'locked' ? new Date() : null,
      extra.doneOn ?? null,
      extra.ticketId ?? null,
    ],
  );
  dates[`${code} ${plannedOn}`] = row.rows[0].id as string;
}

/** A ticket reported at noon of a plant day; a breakdown unless `over` says otherwise. */
async function ticket(
  ref: string,
  code: string,
  day: string,
  over: { kind?: string; status?: string; channel?: string } = {},
): Promise<string> {
  const row = await f.admin.query(
    `INSERT INTO ticket (tenant_id, ref, kind, status, machine_id, problem, reported_at, severity, raised_channel)
     VALUES ($1, $2, $3, $4, $5, 'Spindle noise', $6, 'S3', $7) RETURNING id`,
    [
      A,
      ref,
      over.kind ?? 'stopped',
      over.status ?? 'closed',
      machines[code],
      `${day}T06:30:00Z`,
      over.channel ?? 'floor',
    ],
  );
  return row.rows[0].id as string;
}

beforeAll(async () => {
  f = await startFixture();
  today = new Intl.DateTimeFormat('en-CA', { timeZone: ZONE }).format(new Date());
  for (const code of ['PF-01', 'PF-02', 'PF-03', 'PF-04', 'PF-05', 'PF-06', 'PF-07', 'PF-08'])
    await machine(code, code === 'PF-05' ? 'Cell 9' : 'Cell 1');
  for (const machineId of Object.values(machines))
    await f.admin.query(
      `INSERT INTO pm_plan (tenant_id, machine_id, title, interval_days, last_done_on)
       VALUES ($1, $2, 'Preventive maintenance', 36, '2026-01-01')`,
      [A, machineId],
    );

  // Done on time (a day late, inside the 3 days), followed by a breakdown 3 days after.
  await planned('PF-01', ago(60), 'done', { doneOn: ago(59) });
  await ticket('BD-9101', 'PF-01', ago(56));
  // Done late (10 days after its day), followed by a breakdown 10 days after it was done.
  await planned('PF-02', ago(50), 'done', { doneOn: ago(40) });
  await ticket('BD-9102', 'PF-02', ago(30), { kind: 'support', status: 'working' });
  // Done on its day; the only breakdown comes 20 days after, outside the window.
  await planned('PF-03', ago(45), 'done', { doneOn: ago(45) });
  await ticket('BD-9103', 'PF-03', ago(25));
  // What is not a breakdown after a PM: a cancelled one, a PM job, a work request, one on the PM's own day.
  await ticket('BD-9104', 'PF-03', ago(44), { status: 'cancelled' });
  await ticket('WR-9105', 'PF-03', ago(43), { kind: 'general', channel: 'pm' });
  await ticket('WR-9106', 'PF-03', ago(42), { kind: 'general' });
  await ticket('BD-9107', 'PF-03', ago(45));
  // Done 4 days ago with a breakdown yesterday: listed, but its window is still running.
  await planned('PF-08', ago(5), 'done', { doneOn: ago(4) });
  await ticket('BD-9108', 'PF-08', ago(1), { status: 'open' });

  await planned('PF-04', ago(30), 'missed');
  // Open and overdue: confirmed 2 days ago (inside its tolerance), and locked 10 days ago with its job running.
  await planned('PF-05', ago(2), 'confirmed');
  const job = await ticket('WR-9109', 'PF-06', ago(10), {
    kind: 'general',
    status: 'working',
    channel: 'pm',
  });
  await planned('PF-06', ago(10), 'locked', { ticketId: job });
  await planned('PF-07', addDays(today, 10), 'proposed');
  await planned('PF-07', ago(20), 'cancelled');
  // Before the period: a PM done on time long ago, and an open date nobody ever settled.
  await planned('PF-01', ago(200), 'done', { doneOn: ago(200) });
  await planned('PF-04', ago(150), 'notified');
}, 180_000);

afterAll(async () => f.stop());

describe('the PM figures of a period', () => {
  let body: PmFiguresReply;

  beforeAll(async () => {
    const res = await figures(ago(120), addDays(today, 30));
    expect(res.statusCode, res.body).toBe(200);
    expect(pmFiguresReplySchema.safeParse(res.json()).success, res.body).toBe(true);
    body = res.json() as PmFiguresReply;
  });

  it('PM on time: done inside the tolerance out of the decided dates, with the raw counts', () => {
    expect(body).toMatchObject({ from: ago(120), to: addDays(today, 30), today });
    // Decided: 3 on time (PF-01, PF-03, PF-08), 1 late (PF-02), 1 missed (PF-04), 1 past tolerance (PF-06).
    expect(body.onTime).toEqual({
      onTime: 3,
      early: 0,
      late: 1,
      missed: 1,
      pastTolerance: 1,
      open: 2,
      cancelled: 1,
      pct: 50,
    });
  });

  it('the overdue list: every open date planned before today, oldest first, whatever the period', () => {
    expect(body.overdue).toEqual([
      {
        id: dates[`PF-04 ${ago(150)}`],
        machineId: machines['PF-04'],
        machineCode: 'PF-04',
        cell: 'Cell 1',
        plannedOn: ago(150),
        daysOverdue: 150,
        toleranceDays: 3,
        state: 'notified',
        stage: 'notified',
        pastTolerance: true,
        inProgress: false,
      },
      {
        id: dates[`PF-06 ${ago(10)}`],
        machineId: machines['PF-06'],
        machineCode: 'PF-06',
        cell: 'Cell 1',
        plannedOn: ago(10),
        daysOverdue: 10,
        toleranceDays: 3,
        state: 'locked',
        stage: 'in_progress',
        pastTolerance: true,
        inProgress: true,
      },
      {
        id: dates[`PF-05 ${ago(2)}`],
        machineId: machines['PF-05'],
        machineCode: 'PF-05',
        cell: 'Cell 9',
        plannedOn: ago(2),
        daysOverdue: 2,
        toleranceDays: 3,
        state: 'confirmed',
        stage: 'confirmed',
        pastTolerance: false,
        inProgress: false,
      },
    ]);
  });

  it('the missed dates of the period are listed on their own', () => {
    expect(body.missed).toEqual([
      {
        id: dates[`PF-04 ${ago(30)}`],
        machineId: machines['PF-04'],
        machineCode: 'PF-04',
        cell: 'Cell 1',
        plannedOn: ago(30),
        toleranceDays: 3,
      },
    ]);
  });

  it('breakdowns after PM: 3 and 10 days after count, 20 days after does not', () => {
    const after = body.breakdownsAfter;
    // Four done PMs; PF-08's window is still running, so three are judged and two of them were followed.
    expect(after).toMatchObject({
      windowDays: 14,
      done: 4,
      judged: 3,
      followed: 2,
      sharePct: 66.7,
      breakdowns: 3,
    });
    expect(
      after.rows.map((row) => [
        row.machineCode,
        row.doneOn,
        row.windowOver,
        row.breakdowns.map((b) => [b.ref, b.reportedOn, b.days]),
      ]),
    ).toEqual([
      ['PF-01', ago(59), true, [['BD-9101', ago(56), 3]]],
      ['PF-02', ago(40), true, [['BD-9102', ago(30), 10]]],
      ['PF-08', ago(4), false, [['BD-9108', ago(1), 3]]],
    ]);
    expect(
      after.machines.map((m) => [m.machineCode, m.donePms, m.followedPms, m.breakdowns]),
    ).toEqual(
      expect.arrayContaining([
        ['PF-01', 1, 1, 1],
        ['PF-02', 1, 1, 1],
        ['PF-08', 1, 1, 1],
      ]),
    );
    expect(after.machines).toHaveLength(3);
  });

  it('a period with nothing decided has no percentage', async () => {
    const ahead = (await figures(addDays(today, 5), addDays(today, 30))).json() as PmFiguresReply;
    expect(ahead.onTime).toMatchObject({ open: 1, pct: null });
    expect(ahead.breakdownsAfter).toMatchObject({ done: 0, sharePct: null, rows: [] });
    // The overdue list does not depend on the period.
    expect(ahead.overdue).toHaveLength(3);
    expect(ahead.missed).toEqual([]);
  });
});

describe('who may read the figures', () => {
  it('the supervisor, the head, the plant head and the admin', async () => {
    for (const role of ['supervisor', 'head', 'plant_head', 'admin'])
      expect((await figures(ago(30), today, role)).statusCode, role).toBe(200);
    for (const role of ['technician', 'operator'])
      expect((await figures(ago(30), today, role)).statusCode, role).toBe(403);
  });

  it('needs a period of at most a year, from first', async () => {
    const bad = [
      URL,
      `${URL}?from=${today}`,
      `${URL}?from=${today}&to=${ago(1)}`,
      `${URL}?from=${ago(366)}&to=${today}`,
      `${URL}?from=${ago(30)}&to=${today}&cell=1`,
    ];
    for (const url of bad)
      expect((await f.call('GET', url, f.tokens.head!)).statusCode, url).toBe(422);
    expect((await figures(ago(365), today)).statusCode).toBe(200);
  });

  it('another plant sees nothing of this one', async () => {
    const res = await figures(ago(120), addDays(today, 30), 'b-admin');
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toMatchObject({
      onTime: { onTime: 0, late: 0, missed: 0, pastTolerance: 0, open: 0, cancelled: 0, pct: null },
      overdue: [],
      missed: [],
      breakdownsAfter: { done: 0, judged: 0, followed: 0, sharePct: null, machines: [], rows: [] },
    });
  });
});
