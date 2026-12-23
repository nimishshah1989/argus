// The Desk's PM flow needs "waiting for sign-off" (Nimish, 23 Dec): a done PM says when its report still misses a
// signature, whether a planned date holds the job or not. A report from before the sign-off waits for nobody.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addDays } from '@uptimo/shared';
import { A, SEG_A, startFixture, type Fixture } from './plant-settings-fixture.js';

let f: Fixture;
let today = '';
let machineId = '';
let planId = '';

const SIGNED = { name: 'Asha', at: '2026-12-20T10:00:00.000Z' };
const ALL = { maintenance: SIGNED, production: SIGNED, review: SIGNED };

async function pmJob(ref: string, report: object, dated: boolean): Promise<string> {
  const id = (
    await f.admin.query(
      `INSERT INTO ticket (tenant_id, ref, kind, status, machine_id, problem, reported_at, raised_channel,
                           started_at, closed_at, close_kind, severity)
       VALUES ($1, $2, 'general', 'closed', $3, 'PM due: Preventive maintenance', now() - interval '4 days', 'pm',
               now() - interval '4 days', now() - interval '3 days', 'report', 'S3') RETURNING id`,
      [A, ref, machineId],
    )
  ).rows[0].id as string;
  await f.admin.query(
    `INSERT INTO breakdown_report (tenant_id, ticket_id, machine_id, date, shift_code, problem, downtime_min, pm_report)
     VALUES ($1, $2, $3, $4, 'DAY', 'PM', 0, $5)`,
    [A, id, machineId, addDays(today, -3), JSON.stringify(report)],
  );
  if (dated)
    await f.admin.query(
      `INSERT INTO pm_occurrence (tenant_id, pm_plan_id, machine_id, planned_on, source, state, done_on, ticket_id)
       VALUES ($1, $2, $3, $4, 'plan', 'done', $4, $5)`,
      [A, planId, machineId, addDays(today, -3 - Number(ref.slice(-1))), id],
    );
  return id;
}

beforeAll(async () => {
  f = await startFixture();
  today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
  machineId = (
    await f.admin.query(
      'INSERT INTO machine (tenant_id, code, segment_id, cell) VALUES ($1, $2, $3, $4) RETURNING id',
      [A, 'SGN-01', SEG_A, 'Cell 1'],
    )
  ).rows[0].id as string;
  planId = (
    await f.admin.query(
      `INSERT INTO pm_plan (tenant_id, machine_id, title, interval_days, last_done_on)
       VALUES ($1, $2, 'Preventive maintenance', 90, $3) RETURNING id`,
      [A, machineId, addDays(today, -3)],
    )
  ).rows[0].id as string;
}, 180_000);

afterAll(async () => f.stop());

describe('a done PM waiting for its signatures', () => {
  it('says so until all three have signed, on a planned date and on a job without one', async () => {
    const cases = new Map<string, boolean>();
    for (const dated of [true, false]) {
      const n = dated ? 1 : 4;
      cases.set(await pmJob(`PM-800${n}`, { signoffs: {} }, dated), true);
      cases.set(await pmJob(`PM-800${n + 1}`, { signoffs: ALL }, dated), false);
      cases.set(await pmJob(`PM-800${n + 2}`, {}, dated), false);
    }
    const from = addDays(today, -20);
    const dates = await f.call('GET', `/api/v1/pm/occurrences?from=${from}`, f.tokens.head!);
    const calendar = await f.call(
      'GET',
      `/api/v1/pm/calendar?from=${from}&to=${today}`,
      f.tokens.head!,
    );
    expect(dates.statusCode, dates.body).toBe(200);
    expect(calendar.statusCode, calendar.body).toBe(200);
    type Row = { ticket?: { id: string } | null; ticketId?: string; signoffPending?: true };
    const seen = new Map<string, boolean>();
    for (const row of dates.json().items as Row[])
      if (row.ticket) seen.set(row.ticket.id, row.signoffPending === true);
    for (const row of calendar.json().items as (Row & { occurrenceId: string | null })[])
      if (row.ticketId && row.occurrenceId === null)
        seen.set(row.ticketId, row.signoffPending === true);
    for (const [id, pending] of cases) expect([id, seen.get(id)]).toEqual([id, pending]);
  });
});
