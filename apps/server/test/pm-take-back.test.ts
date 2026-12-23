// ADR 0316 with ADR 0276 rule 5: after a PM the Floor's list says who the machine waits for, and production takes it
// back from there. Made-up plant.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addDays, pmUpcomingReplySchema, type PmRequestItem } from '@uptimo/shared';
import { A, PASSWORD, SEG_A, startFixture, type Fixture } from './plant-settings-fixture.js';

let f: Fixture;
let today = '';
const jobs: Record<string, string> = {};

const id = async (sql: string, values: unknown[]): Promise<string> =>
  (await f.admin.query(sql, values)).rows[0].id as string;

/** A finished PM of its own machine, `ago` days back, with the signatures its report holds (null: before sign-off). */
async function donePm(code: string, ago: number, signoffs: object | null): Promise<void> {
  const machine = await id(
    `INSERT INTO machine (tenant_id, code, segment_id, cell) VALUES ($1, $2, $3, 'Cell 1') RETURNING id`,
    [A, code, SEG_A],
  );
  const day = addDays(today, -ago);
  const plan = await id(
    `INSERT INTO pm_plan (tenant_id, machine_id, title, interval_days, last_done_on)
     VALUES ($1, $2, 'Quarterly PM', 90, $3) RETURNING id`,
    [A, machine, day],
  );
  jobs[code] = await id(
    `INSERT INTO ticket (tenant_id, ref, kind, status, machine_id, problem, reported_at, raised_channel, started_at,
                         closed_at, close_kind, severity)
     VALUES ($1, $2, 'general', 'closed', $3, 'PM due', now() - interval '2 hours', 'pm', now() - interval '2 hours',
             now() - interval '1 hour', 'report', 'S3') RETURNING id`,
    [A, `PM-${code}`, machine],
  );
  await f.admin.query(
    `INSERT INTO breakdown_report (tenant_id, ticket_id, machine_id, date, shift_code, problem, downtime_min, pm_report)
     VALUES ($1, $2, $3, $4, 'DAY', 'PM', 0, $5)`,
    [A, jobs[code], machine, day, JSON.stringify(signoffs ? { signoffs } : {})],
  );
  await f.admin.query(
    `INSERT INTO pm_occurrence (tenant_id, pm_plan_id, machine_id, planned_on, source, state, done_on, ticket_id)
     VALUES ($1, $2, $3, $4, 'plan', 'done', $4, $5)`,
    [A, plan, machine, day, jobs[code]],
  );
}

async function listed(token: string): Promise<Record<string, PmRequestItem['handover']>> {
  const res = await f.call('GET', '/api/v1/pm/upcoming', token);
  expect(res.statusCode, res.body).toBe(200);
  const { items } = pmUpcomingReplySchema.parse(res.json());
  return Object.fromEntries(items.map((item) => [item.machineCode, item.handover]));
}

const SIGNED = {
  personId: '30000000-0000-4000-8000-000000000009',
  name: 'Made-up Lead',
  at: '2026-12-20T10:00:00.000Z',
};

beforeAll(async () => {
  f = await startFixture();
  today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  await donePm('TB-NEW', 1, {});
  await donePm('TB-WAITS', 40, { maintenance: SIGNED });
  await donePm('TB-TAKEN', 40, { maintenance: SIGNED, production: SIGNED });
  await donePm('TB-PAPER', 2, null);
  await donePm('TB-OLD', 91, { maintenance: SIGNED });
}, 120_000);
afterAll(() => f?.stop());

describe('taking the machine back from the Floor', () => {
  it('lists a finished PM 14 days, longer while production has not taken it back, and at most 90', async () => {
    const all = await listed(f.tokens.operator!);
    expect(Object.keys(all).sort()).toEqual(['TB-NEW', 'TB-PAPER', 'TB-WAITS']);
    expect(all['TB-PAPER']).toBeNull();
    expect(all['TB-NEW']).toMatchObject({ waitsFor: 'maintenance', canTake: false });
    expect(all['TB-WAITS']).toMatchObject({
      ticketId: jobs['TB-WAITS'],
      waitsFor: 'production',
      canTake: true,
    });
  });

  it('only a login that signs for production may; a shared phone may not, whoever is chosen on it', async () => {
    for (const [role, may] of Object.entries({ supervisor: true, technician: false, head: false }))
      expect((await listed(f.tokens[role]!))['TB-WAITS']!.canTake, role).toBe(may);
    const person = await id(
      `SELECT person_id AS id FROM login WHERE tenant_id = $1 AND username = 'plant-a-operator'`,
      [A],
    );
    const res = await f.app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      headers: { host: 'plant-a.localhost', 'content-type': 'application/json' },
      payload: { username: 'plant-a-shared-operator', password: PASSWORD, actingPersonId: person },
    });
    expect((await listed(res.json().token as string))['TB-WAITS']).toMatchObject({
      waitsFor: 'production',
      canTake: false,
    });
  });

  it('an operator signs, and the list names who took it back', async () => {
    await f.admin.query('UPDATE pm_occurrence SET done_on = $2 WHERE ticket_id = $1', [
      jobs['TB-WAITS'],
      addDays(today, -3),
    ]);
    const url = `/api/v1/tickets/${jobs['TB-WAITS']}/pm-signoff`;
    const signed = await f.call('POST', url, f.tokens.operator!, { as: 'production' });
    expect(signed.statusCode, signed.body).toBe(200);
    expect((await listed(f.tokens.operator!))['TB-WAITS']).toMatchObject({
      waitsFor: null,
      taken: { by: 'plant-a operator' },
      canTake: false,
    });
  });
});
