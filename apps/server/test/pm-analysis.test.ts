// ADR 0315 (Bhaven's review row PM20): PM analytics of a period, read from the plant's PM log. One plant with two
// PM jobs filed in the app against a checklist, a PM line of the plant's own log with no job, a PM job filed twice
// (counted once, by its newer report), a cancelled PM job, a breakdown report (not a PM) and a PM before the period.
// Then who may read it, and another plant.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addDays, pmAnalysisReplySchema, type PmAnalysisReply } from '@uptimo/shared';
import { A, SEG_A, startFixture, type Fixture, type Res } from './plant-settings-fixture.js';

const URL = '/api/v1/pm/analysis';
const ZONE = 'Asia/Kolkata';

let f: Fixture;
let today = '';
let body3: PmAnalysisReply;
const ago = (days: number): string => addDays(today, -days);
const machines: Record<string, string> = {};

const analysis = (months: number, role = 'head'): Promise<Res> =>
  f.call('GET', `${URL}?months=${months}`, f.tokens[role]!);

async function machine(code: string, category: string | null): Promise<void> {
  const row = await f.admin.query(
    'INSERT INTO machine (tenant_id, code, segment_id, cell, category) VALUES ($1, $2, $3, $4, $5) RETURNING id',
    [A, code, SEG_A, 'Cell 1', category],
  );
  machines[code] = row.rows[0].id as string;
}

async function job(
  ref: string,
  code: string,
  day: string,
  over: { status?: string; active?: number } = {},
) {
  const row = await f.admin.query(
    `INSERT INTO ticket (tenant_id, ref, kind, status, machine_id, problem, reported_at, severity, raised_channel,
                         active_min)
     VALUES ($1, $2, 'general', $3, $4, 'Preventive maintenance', $5, 'S3', 'pm', $6) RETURNING id`,
    [A, ref, over.status ?? 'closed', machines[code], `${day}T04:30:00Z`, over.active ?? 0],
  );
  return row.rows[0].id as string;
}

async function report(
  code: string,
  day: string,
  over: {
    ticketId?: string;
    downtime?: number;
    maintCode?: string | null;
    pm?: object | null;
    at?: string;
  },
): Promise<void> {
  await f.admin.query(
    `INSERT INTO breakdown_report (tenant_id, ticket_id, machine_id, date, shift_code, problem, downtime_min,
                                   maint_code, pm_report, submitted_at)
     VALUES ($1, $2, $3, $4, 'A', 'PM', $5, $6, $7, $8)`,
    [
      A,
      over.ticketId ?? null,
      machines[code],
      day,
      over.downtime ?? 0,
      over.maintCode === undefined ? 'PM' : over.maintCode,
      over.pm === undefined ? null : over.pm,
      over.at ?? `${day}T10:00:00Z`,
    ],
  );
}

beforeAll(async () => {
  f = await startFixture();
  today = new Intl.DateTimeFormat('en-CA', { timeZone: ZONE }).format(new Date());
  await machine('PA-01', 'Turning Center');
  await machine('PA-02', 'Turning Center');
  await machine('PA-03', 'VMC');
  await machine('PA-04', null);

  // Filed in the app: 30 of 32 points ticked, 3 hours of machine time.
  const one = await job('PM-9201', 'PA-01', ago(10));
  await report('PA-01', ago(10), {
    ticketId: one,
    downtime: 180,
    pm: { total: 32, undone: ['p1', 'p2'], readings: {} },
  });
  // Filed in the app with no machine time recorded: the job's hands-on 60 minutes stand in.
  const two = await job('PM-9202', 'PA-02', ago(5), { active: 60 });
  await report('PA-02', ago(5), { ticketId: two, pm: { total: 32, undone: [], readings: {} } });
  // A line of the plant's own log: 90 minutes, no checklist, no job.
  await report('PA-03', ago(20), { downtime: 90 });
  // Filed twice: only the newer report counts.
  const twice = await job('PM-9203', 'PA-04', ago(3));
  await report('PA-04', ago(3), { ticketId: twice, downtime: 999, at: `${ago(3)}T09:00:00Z` });
  await report('PA-04', ago(3), { ticketId: twice, downtime: 45, at: `${ago(3)}T11:00:00Z` });
  // Not PMs of the period: a cancelled job, a breakdown, and a PM before the period.
  const cancelled = await job('PM-9204', 'PA-01', ago(8), { status: 'cancelled' });
  await report('PA-01', ago(8), { ticketId: cancelled, downtime: 500 });
  await report('PA-02', ago(7), { downtime: 300, maintCode: 'M' });
  await report('PA-03', ago(200), { downtime: 700 });
}, 180_000);

afterAll(async () => f.stop());

describe('PM analytics of a period', () => {
  let body: PmAnalysisReply;

  beforeAll(async () => {
    const res = await analysis(3);
    expect(res.statusCode, res.body).toBe(200);
    expect(pmAnalysisReplySchema.safeParse(res.json()).success, res.body).toBe(true);
    body = res.json() as PmAnalysisReply;
    body3 = body;
  });

  it('reads each PM of the period once, newest first, with its machine', () => {
    expect(body.rows.map((r) => [r.ref, r.machineCode, r.date, r.minutes])).toEqual([
      ['PM-9203', 'PA-04', ago(3), 45],
      ['PM-9202', 'PA-02', ago(5), 60],
      ['PM-9201', 'PA-01', ago(10), 180],
      [null, 'PA-03', ago(20), 90],
    ]);
    expect(body.rows[2]).toMatchObject({
      category: 'Turning Center',
      cell: 'Cell 1',
      points: { total: 32, ticked: 30 },
    });
    expect(body.rows[3]!.points).toBeNull();
  });

  it('averages time over every PM and the ticked share over the PMs with a checklist', () => {
    expect(body.all).toMatchObject({
      pms: 4,
      timed: 4,
      avgMinutes: 94,
      withPoints: 2,
      tickedPct: 96.9,
      allTicked: 1,
      someUnticked: 1,
      pointsTotal: 64,
      pointsTicked: 62,
    });
  });

  it('averages time by machine category, no category last', () => {
    expect(body.byCategory.map((g) => [g.category, g.pms, g.avgMinutes])).toEqual([
      ['Turning Center', 2, 120],
      ['VMC', 1, 90],
      [null, 1, 45],
    ]);
  });
});

describe('who may read PM analytics', () => {
  it('whoever reads the planned PM dates: technician, supervisor, head, plant head, admin', async () => {
    for (const role of ['technician', 'supervisor', 'head', 'plant_head', 'admin'])
      expect((await analysis(1, role)).statusCode, role).toBe(200);
    expect((await analysis(1, 'operator')).statusCode).toBe(403);
  });

  it('reads three months unless asked for one or twelve', async () => {
    const plain = await f.call('GET', URL, f.tokens.head!);
    expect(plain.json()).toMatchObject({ from: body3.from, to: today });
    expect(((await analysis(12)).json() as PmAnalysisReply).rows).toHaveLength(5);
    expect(((await analysis(1)).json() as PmAnalysisReply).rows).toHaveLength(4);
    expect((await f.call('GET', `${URL}?months=2`, f.tokens.head!)).statusCode).toBe(422);
  });

  it('another plant sees none of these PMs', async () => {
    const res = await analysis(3, 'b-admin');
    expect(res.statusCode, res.body).toBe(200);
    expect((res.json() as PmAnalysisReply).rows).toEqual([]);
  });
});
