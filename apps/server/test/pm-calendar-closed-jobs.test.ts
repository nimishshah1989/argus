// Demo check 23 Dec: PMs closed as jobs with no planned date (history from before ADR 0095) never showed on the PM
// calendar, and "Breakdowns after PM" read "0 of 0 done PMs". Such a job now prints as a done PM on the day it was
// closed and counts as a done PM in the figures; a job a date already holds still prints once, as its date.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addDays } from '@uptimo/shared';
import { A, SEG_A, startFixture, type Fixture } from './plant-settings-fixture.js';

const ZONE = 'Asia/Kolkata';

let f: Fixture;
let today = '';
let machineId = '';
let loose = '';
let held = '';

async function pmJob(ref: string, closedDaysAgo: number): Promise<string> {
  const row = await f.admin.query(
    `INSERT INTO ticket (tenant_id, ref, kind, status, machine_id, problem, reported_at, raised_channel,
                         started_at, closed_at, close_kind, severity)
     VALUES ($1, $2, 'general', 'closed', $3, 'PM due: Preventive maintenance',
             now() - make_interval(days => $4 + 1), 'pm',
             now() - make_interval(days => $4 + 1), now() - make_interval(days => $4), 'report', 'S3')
     RETURNING id`,
    [A, ref, machineId, closedDaysAgo],
  );
  return row.rows[0].id as string;
}

beforeAll(async () => {
  f = await startFixture();
  today = new Intl.DateTimeFormat('en-CA', { timeZone: ZONE }).format(new Date());
  machineId = (
    await f.admin.query(
      'INSERT INTO machine (tenant_id, code, segment_id, cell) VALUES ($1, $2, $3, $4) RETURNING id',
      [A, 'CLS-01', SEG_A, 'Cell 1'],
    )
  ).rows[0].id as string;
  const plan = (
    await f.admin.query(
      `INSERT INTO pm_plan (tenant_id, machine_id, title, interval_days, last_done_on)
       VALUES ($1, $2, 'Preventive maintenance', 90, $3) RETURNING id`,
      [A, machineId, addDays(today, -5)],
    )
  ).rows[0].id as string;
  loose = await pmJob('PM-9001', 10);
  held = await pmJob('PM-9002', 5);
  await f.admin.query(
    `INSERT INTO pm_occurrence (tenant_id, pm_plan_id, machine_id, planned_on, source, state, done_on, ticket_id)
     VALUES ($1, $2, $3, $4, 'plan', 'done', $4, $5)`,
    [A, plan, machineId, addDays(today, -5), held],
  );
}, 180_000);

afterAll(async () => f.stop());

describe('PM jobs closed with no planned date', () => {
  it('print on the calendar as done on their close day; a held job prints once, as its date', async () => {
    const res = await f.call(
      'GET',
      `/api/v1/pm/calendar?from=${addDays(today, -20)}&to=${addDays(today, 5)}`,
      f.tokens.head!,
    );
    expect(res.statusCode, res.body).toBe(200);
    const items = res.json().items as {
      ticketId: string | null;
      stage: string | null;
      scheduledOn: string;
      movable: boolean;
    }[];
    const looseItems = items.filter((item) => item.ticketId === loose);
    expect(looseItems).toHaveLength(1);
    expect(looseItems[0]).toMatchObject({ stage: 'done', movable: false });
    expect(looseItems[0]!.scheduledOn).toBe(addDays(today, -10));
    expect(items.filter((item) => item.ticketId === held)).toHaveLength(1);
  });

  it('count as done PMs in "Breakdowns after PM"', async () => {
    const res = await f.call(
      'GET',
      `/api/v1/pm/figures?from=${addDays(today, -30)}&to=${today}`,
      f.tokens.head!,
    );
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json().breakdownsAfter.done).toBe(2);
  });
});
