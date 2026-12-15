// ADR 0148: the PM calendar and the compliance figures read the planned PM dates. A machine's dates are its PMs on
// the calendar, each with its own id and stage; a machine with no open date keeps its plan's next due; a drag of a
// date is the date's own move; PM dates says how often the plan comes round and when the machine was last done; and
// the engine judges the dates.
import { withTenant } from '@uptimo/db';
import { computePmCompliance } from '@uptimo/domain/pm-compliance';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addDays } from '@uptimo/shared';
import { loadEngineData } from '../src/modules/analytics/index.js';
import { A, SEG_A, startFixture, type Fixture } from './plant-settings-fixture.js';

const ZONE = 'Asia/Kolkata';

let f: Fixture;
let today = '';
/** A Monday to Saturday on or after `day`. */
const working = (day: string): string =>
  new Date(`${day}T00:00:00Z`).getUTCDay() === 0 ? addDays(day, 1) : day;

type Item = {
  occurrenceId: string | null;
  stage: string | null;
  machineCode: string;
  scheduledOn: string;
  status: string;
  movable: boolean;
  crowded: boolean;
  toleranceDays: number;
};

async function machine(code: string): Promise<string> {
  const row = await f.admin.query(
    'INSERT INTO machine (tenant_id, code, segment_id, cell) VALUES ($1, $2, $3, $4) RETURNING id',
    [A, code, SEG_A, 'Cell 1'],
  );
  return row.rows[0].id as string;
}

async function plan(machineId: string, intervalDays: number, lastDoneOn: string): Promise<string> {
  const row = await f.admin.query(
    `INSERT INTO pm_plan (tenant_id, machine_id, title, interval_days, last_done_on)
     VALUES ($1, $2, 'Preventive maintenance (CE-MTN-F-02)', $3, $4) RETURNING id`,
    [A, machineId, intervalDays, lastDoneOn],
  );
  return row.rows[0].id as string;
}

/** A date as the loader writes it: any state, straight into the table. */
async function date(
  planId: string,
  machineId: string,
  plannedOn: string,
  state = 'proposed',
): Promise<string> {
  const row = await f.admin.query(
    `INSERT INTO pm_occurrence (tenant_id, pm_plan_id, machine_id, planned_on, source, state, done_on)
     VALUES ($1, $2, $3, $4, 'plan', $5, $6) RETURNING id`,
    [A, planId, machineId, plannedOn, state, state === 'done' ? plannedOn : null],
  );
  return row.rows[0].id as string;
}

const calendar = async (from: string, to: string, role = 'head'): Promise<Item[]> => {
  const res = await f.call('GET', `/api/v1/pm/calendar?from=${from}&to=${to}`, f.tokens[role]!);
  expect(res.statusCode, res.body).toBe(200);
  return res.json().items as Item[];
};
const of = (items: Item[], code: string) => items.filter((item) => item.machineCode === code);

let dated = '';
let datedPlan = '';
let undated = '';
const ids: Record<string, string> = {};
let from = '';
let to = '';

beforeAll(async () => {
  f = await startFixture();
  today = new Intl.DateTimeFormat('en-CA', { timeZone: ZONE }).format(new Date());
  from = addDays(today, -20);
  to = addDays(today, 30);
  dated = await machine('PMD-01');
  datedPlan = await plan(dated, 30, addDays(today, -60));
  ids.done = await date(datedPlan, dated, addDays(today, -15), 'done');
  ids.missed = await date(datedPlan, dated, addDays(today, -10), 'missed');
  ids.cancelled = await date(datedPlan, dated, addDays(today, -5), 'cancelled');
  ids.next = await date(datedPlan, dated, working(addDays(today, 10)));
  ids.after = await date(datedPlan, dated, working(addDays(today, 25)));
  undated = await machine('PMD-02');
  await plan(undated, 30, addDays(today, -25));
}, 180_000);

afterAll(async () => f.stop());

describe('GET /api/v1/pm/calendar reads the planned PM dates', () => {
  it('shows every date of a machine in the range as itself, and leaves out a cancelled one', async () => {
    const items = of(await calendar(from, to), 'PMD-01');
    expect(items.map((i) => [i.occurrenceId, i.stage, i.movable, i.status])).toEqual([
      [ids.done, 'done', false, 'planned'],
      [ids.missed, 'missed', false, 'planned'],
      [ids.next, 'proposed', true, 'planned'],
      [ids.after, 'proposed', true, 'planned'],
    ]);
    // A 30-day plan's tolerance (`pmToleranceDays`): round(15 × 30 / 182) = 2.
    expect(items[2]!.toleranceDays).toBe(2);
  });

  it('keeps the plan’s next due for a machine with no date, as a projection with no date id', async () => {
    const items = of(await calendar(from, to), 'PMD-02');
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ occurrenceId: null, stage: null, status: 'planned' });
  });

  it('is for the analytics readers only', async () => {
    const res = await f.call(
      'GET',
      `/api/v1/pm/calendar?from=${from}&to=${to}`,
      f.tokens.operator!,
    );
    expect(res.statusCode).toBe(403);
  });

  it('follows a date’s own move, which is what a drag sends', async () => {
    const target = working(addDays(today, 12));
    const moved = await f.call('POST', `/api/v1/pm/occurrences/${ids.next}/move`, f.tokens.head!, {
      plannedOn: target,
    });
    expect(moved.statusCode, moved.body).toBe(200);
    const items = of(await calendar(from, to), 'PMD-01');
    expect(items.find((i) => i.occurrenceId === ids.next)!.scheduledOn).toBe(target);
  });

  it('gives a machine with no date a proposed date where the drag dropped it, and its projection goes', async () => {
    const target = working(addDays(today, 6));
    const res = await f.call('POST', '/api/v1/pm/occurrences', f.tokens.head!, {
      machineId: undated,
      plannedOn: target,
    });
    expect(res.statusCode, res.body).toBe(200);
    const items = of(await calendar(from, to), 'PMD-02');
    expect(items.map((i) => [i.scheduledOn, i.stage])).toEqual([[target, 'proposed']]);
  });
});

describe('PM dates say how often and when last done', () => {
  it('carries the plan’s interval and the machine’s newest done date', async () => {
    const res = await f.call('GET', `/api/v1/pm/occurrences/${ids.after}`, f.tokens.head!);
    expect(res.statusCode, res.body).toBe(200);
    // The done date (15 days ago) is newer than the plan's own record (60 days ago).
    expect(res.json()).toMatchObject({ intervalDays: 30, lastDoneOn: addDays(today, -15) });
  });

  it('falls back to the plan’s record when the machine has no done date', async () => {
    const res = await f.call('GET', `/api/v1/pm/occurrences?machineId=${undated}`, f.tokens.head!);
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json().items[0]).toMatchObject({
      intervalDays: 30,
      lastDoneOn: addDays(today, -25),
    });
  });
});

describe('the compliance figure judges the dates', () => {
  it('reads the plant’s dates and counts the done one on time and the missed one as not done', async () => {
    const data = await withTenant(f.db.app, A, (tx) => loadEngineData(tx, A));
    expect(data.pmDates!.filter((d) => d.machineId === dated)).toHaveLength(5);
    const own = {
      ...data,
      pmDates: data.pmDates!.filter((d) => d.machineId === dated),
      tickets: [],
    };
    const pm = computePmCompliance(own, { from, to: today, asOf: today }).value.pm;
    expect(pm).toMatchObject({ onTime: 1, overdue: 1, cancelled: 0, eligible: 2, pct: 50 });
  });
});
