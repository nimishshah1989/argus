// Nimish 23 Dec: a PM that is due or late on a machine with an open breakdown shows as "machine down" on the PM
// calendar. The calendar reply names that breakdown; a PM far off, a done PM and a running machine carry nothing.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addDays } from '@uptimo/shared';
import { A, SEG_A, startFixture, type Fixture } from './plant-settings-fixture.js';

const ZONE = 'Asia/Kolkata';

let f: Fixture;
let today = '';
const working = (day: string): string =>
  new Date(`${day}T00:00:00Z`).getUTCDay() === 0 ? addDays(day, 1) : day;

type Item = {
  occurrenceId: string | null;
  machineCode: string;
  machineDown?: { ticketId: string; ref: string };
};

async function machine(code: string): Promise<string> {
  const row = await f.admin.query(
    'INSERT INTO machine (tenant_id, code, segment_id, cell) VALUES ($1, $2, $3, $4) RETURNING id',
    [A, code, SEG_A, 'Cell 1'],
  );
  return row.rows[0].id as string;
}

async function plan(machineId: string): Promise<string> {
  const row = await f.admin.query(
    `INSERT INTO pm_plan (tenant_id, machine_id, title, interval_days, last_done_on)
     VALUES ($1, $2, 'Preventive maintenance (CE-MTN-F-02)', 30, $3) RETURNING id`,
    [A, machineId, addDays(today, -60)],
  );
  return row.rows[0].id as string;
}

async function date(planId: string, machineId: string, on: string, state = 'proposed') {
  const row = await f.admin.query(
    `INSERT INTO pm_occurrence (tenant_id, pm_plan_id, machine_id, planned_on, source, state, done_on)
     VALUES ($1, $2, $3, $4, 'plan', $5, $6) RETURNING id`,
    [A, planId, machineId, on, state, state === 'done' ? on : null],
  );
  return row.rows[0].id as string;
}

async function breakdown(ref: string, machineId: string, status: string): Promise<string> {
  const row = await f.admin.query(
    `INSERT INTO ticket (tenant_id, ref, kind, status, machine_id, problem, reported_at, severity)
     VALUES ($1, $2, 'stopped', $3, $4, 'Spindle noise', now(), 'S3') RETURNING id`,
    [A, ref, status, machineId],
  );
  return row.rows[0].id as string;
}

const ids = {} as Record<'done' | 'late' | 'far' | 'running', string>;
let bd = '';

beforeAll(async () => {
  f = await startFixture();
  today = new Intl.DateTimeFormat('en-CA', { timeZone: ZONE }).format(new Date());
  const down = await machine('DWN-01');
  const downPlan = await plan(down);
  ids.done = await date(downPlan, down, addDays(today, -12), 'done');
  ids.late = await date(downPlan, down, addDays(today, -3));
  ids.far = await date(downPlan, down, working(addDays(today, 40)));
  bd = await breakdown('BD-9101', down, 'waiting');
  const running = await machine('DWN-02');
  ids.running = await date(await plan(running), running, addDays(today, -3));
  await breakdown('BD-9102', running, 'closed');
}, 180_000);

afterAll(async () => f.stop());

describe('the PM calendar names an open breakdown on a due or late PM', () => {
  it('marks the late PM of a machine that is down, and not its done or far-off PM, nor a running machine', async () => {
    const res = await f.call(
      'GET',
      `/api/v1/pm/calendar?from=${addDays(today, -20)}&to=${addDays(today, 45)}`,
      f.tokens.head!,
    );
    expect(res.statusCode, res.body).toBe(200);
    const items = res.json().items as Item[];
    const byId = new Map(items.map((item) => [item.occurrenceId, item]));
    expect(byId.get(ids.late)?.machineDown).toEqual({ ticketId: bd, ref: 'BD-9101' });
    expect(byId.get(ids.done)?.machineDown).toBeUndefined();
    expect(byId.get(ids.far)?.machineDown).toBeUndefined();
    expect(byId.get(ids.running)?.machineDown).toBeUndefined();
  });

  it('says the same on the PM dates list, so every PM page agrees (23 Dec check)', async () => {
    const res = await f.call(
      'GET',
      `/api/v1/pm/occurrences?from=${addDays(today, -20)}&to=${addDays(today, 45)}`,
      f.tokens.head!,
    );
    expect(res.statusCode, res.body).toBe(200);
    const items = res.json().items as { id: string; machineDown?: unknown }[];
    const byId = new Map(items.map((item) => [item.id, item]));
    expect(byId.get(ids.late)?.machineDown).toEqual({ ticketId: bd, ref: 'BD-9101' });
    expect(byId.get(ids.far)?.machineDown).toBeUndefined();
    expect(byId.get(ids.running)?.machineDown).toBeUndefined();
  });
});
