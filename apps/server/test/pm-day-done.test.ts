// ADR 0317: a PM closed on another day stays on its planned day and takes nobody's time there. Made-up plant.
import { afterAll, beforeAll, expect, it } from 'vitest';
import { addDays, pmDayReplySchema } from '@uptimo/shared';
import { A, SEG_A, startFixture, type Fixture } from './plant-settings-fixture.js';

let f: Fixture;
const id = async (sql: string, values: unknown[]): Promise<string> =>
  (await f.admin.query(sql, values)).rows[0].id as string;

beforeAll(async () => {
  f = await startFixture();
}, 120_000);
afterAll(() => f?.stop());

it('lists a PM done early with its day, and leaves its person free', async () => {
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  const day = addDays(today, 7);
  const fitter = await id(
    `INSERT INTO person (tenant_id, name, team, active) VALUES ($1, 'Fitter One', 'maintenance', true) RETURNING id`,
    [A],
  );
  const machine = await id(
    `INSERT INTO machine (tenant_id, code, segment_id, cell) VALUES ($1, 'PE-01', $2, 'Cell 1') RETURNING id`,
    [A, SEG_A],
  );
  const plan = await id(
    `INSERT INTO pm_plan (tenant_id, machine_id, title, interval_days) VALUES ($1, $2, 'Quarterly PM', 90) RETURNING id`,
    [A, machine],
  );
  const date = await id(
    `INSERT INTO pm_occurrence (tenant_id, pm_plan_id, machine_id, planned_on, source, state, confirmed_at, done_on)
     VALUES ($1, $2, $3, $4, 'plan', 'done', now(), $5) RETURNING id`,
    [A, plan, machine, day, today],
  );
  await f.admin.query(
    `INSERT INTO pm_assignment (tenant_id, pm_occurrence_id, person_id, role) VALUES ($1, $2, $3, 'primary')`,
    [A, date, fitter],
  );
  const res = await f.call('GET', `/api/v1/pm/day?day=${day}`, f.tokens.head!);
  expect(res.statusCode, res.body).toBe(200);
  const reply = pmDayReplySchema.parse(res.json());
  expect(reply.items).toMatchObject([{ machineCode: 'PE-01', stage: 'done', doneOn: today }]);
  expect(reply.items[0]!.people).toHaveLength(1);
  expect(reply.team.onPm).toBe(0);
  expect(reply.people.find((one) => one.personId === fitter)).toMatchObject({ pms: [] });
});
