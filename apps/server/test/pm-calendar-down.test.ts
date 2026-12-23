// Nimish 23 Dec, 07:07Z: "in PM; machine down doesn't make sense, we can remove that". A PM on a machine with an open
// breakdown shows its own stage on every PM page, and the replies name no breakdown.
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
  stage: string | null;
  machineDown?: unknown;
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

beforeAll(async () => {
  f = await startFixture();
  today = new Intl.DateTimeFormat('en-CA', { timeZone: ZONE }).format(new Date());
  const down = await machine('DWN-01');
  const downPlan = await plan(down);
  ids.done = await date(downPlan, down, addDays(today, -12), 'done');
  ids.late = await date(downPlan, down, addDays(today, -3));
  ids.far = await date(downPlan, down, working(addDays(today, 40)));
  await breakdown('BD-9101', down, 'waiting');
  const running = await machine('DWN-02');
  ids.running = await date(await plan(running), running, addDays(today, -3));
  await breakdown('BD-9102', running, 'closed');
}, 180_000);

afterAll(async () => f.stop());

describe('a PM on a machine with an open breakdown shows its own stage only', () => {
  const range = () => `from=${addDays(today, -20)}&to=${addDays(today, 45)}`;

  it('on the PM calendar', async () => {
    const res = await f.call('GET', `/api/v1/pm/calendar?${range()}`, f.tokens.head!);
    expect(res.statusCode, res.body).toBe(200);
    const items = res.json().items as Item[];
    const byId = new Map(items.map((item) => [item.occurrenceId, item]));
    expect(byId.get(ids.late)?.stage).toBe('proposed');
    expect(byId.get(ids.running)?.stage).toBe('proposed');
    expect(byId.get(ids.done)?.stage).toBe('done');
    expect(items.filter((item) => 'machineDown' in item)).toEqual([]);
  });

  it('on the PM dates list', async () => {
    const res = await f.call('GET', `/api/v1/pm/occurrences?${range()}`, f.tokens.head!);
    expect(res.statusCode, res.body).toBe(200);
    const items = res.json().items as (Item & { id: string })[];
    expect(items.find((item) => item.id === ids.late)?.stage).toBe('proposed');
    expect(items.filter((item) => 'machineDown' in item)).toEqual([]);
  });
});
