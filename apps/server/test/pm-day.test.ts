// ADR 0317 (Bhaven's PM32): one day of the PM calendar with its people and their hours. Made-up plant.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addDays, pmDayReplySchema, type PmDayReply } from '@uptimo/shared';
import { A, B, SEG_A, startFixture, type Fixture, type Res } from './plant-settings-fixture.js';

let f: Fixture;
let day = '';
const person: Record<string, string> = {};
const dates: Record<string, string> = {};

const id = async (sql: string, values: unknown[]): Promise<string> =>
  (await f.admin.query(sql, values)).rows[0].id as string;
const get = (role: string, asked: string): Promise<Res> =>
  f.call('GET', `/api/v1/pm/day?day=${asked}`, f.tokens[role]!);
async function read(asked: string, role = 'head'): Promise<PmDayReply> {
  const res = await get(role, asked);
  expect(res.statusCode, res.body).toBe(200);
  return pmDayReplySchema.parse(res.json());
}

/** A machine with a plan and one date production has agreed. */
async function planned(code: string, on: string): Promise<void> {
  const machine = await id(
    `INSERT INTO machine (tenant_id, code, segment_id, cell) VALUES ($1, $2, $3, 'Cell 1') RETURNING id`,
    [A, code, SEG_A],
  );
  const plan = await id(
    `INSERT INTO pm_plan (tenant_id, machine_id, title, interval_days, last_done_on)
     VALUES ($1, $2, 'Quarterly PM', 90, $3) RETURNING id`,
    [A, machine, addDays(on, -90)],
  );
  dates[code] = await id(
    `INSERT INTO pm_occurrence (tenant_id, pm_plan_id, machine_id, planned_on, source, state, confirmed_at)
     VALUES ($1, $2, $3, $4, 'plan', 'confirmed', now()) RETURNING id`,
    [A, plan, machine, on],
  );
}

beforeAll(async () => {
  f = await startFixture();
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  day = addDays(today, 7);
  while (new Date(`${day}T00:00:00Z`).getUTCDay() === 0) day = addDays(day, 1);
  for (const [name, team, active] of [
    ['Fitter One', 'maintenance', true],
    ['Fitter Two', 'maintenance', true],
    ['Fitter Left', 'maintenance', false],
    ['Line Person', 'production', true],
  ] as const)
    person[name] = await id(
      'INSERT INTO person (tenant_id, name, team, active) VALUES ($1, $2, $3, $4) RETURNING id',
      [A, name, team, active],
    );
  await planned('PD-01', day);
  await planned('PD-02', day);
  await planned('PD-03', addDays(day, 30));
}, 120_000);
afterAll(() => f?.stop());

describe('GET /api/v1/pm/day', () => {
  it('lists the day’s PMs only, with nobody on them and no time set', async () => {
    const reply = await read(day);
    expect(reply.items.map((item) => item.machineCode).sort()).toEqual(['PD-01', 'PD-02']);
    expect(reply.items[0]).toMatchObject({ standardMinutes: null, people: [], cell: 'Cell 1' });
    expect(reply.workingDay).toBe(true);
  });

  it('gives each working maintenance person the plant’s shift, and says that is where the hours come from', async () => {
    const reply = await read(day);
    expect(reply.hoursFrom).toBe('shift');
    const names = reply.people.map((one) => one.name);
    expect(names).toEqual(expect.arrayContaining(['Fitter One', 'Fitter Two']));
    // Seats at a desk, people who left and production are nobody's to plan.
    for (const out of ['Fitter Left', 'Line Person', 'plant-a head', 'plant-a admin'])
      expect(names).not.toContain(out);
    expect(reply.people.find((one) => one.name === 'Fitter One')).toMatchObject({
      minutes: 630,
      freeMinutes: 630,
      pms: [],
    });
    expect(reply.team.freeMinutes).toBe(630 * reply.people.length);
  });

  it('puts a person’s PM on their day, first in the list, with the free time unknown until the PM has a time', async () => {
    const put = await f.call(
      'PUT',
      `/api/v1/pm/occurrences/${dates['PD-01']}/assignments`,
      f.tokens.head!,
      { assignments: [{ personId: person['Fitter Two'], role: 'primary' }] },
    );
    expect(put.statusCode, put.body).toBe(200);
    const reply = await read(day);
    expect(reply.people[0]).toMatchObject({
      name: 'Fitter Two',
      pms: [dates['PD-01']],
      untimed: 1,
      freeMinutes: null,
    });
    expect(reply.team).toMatchObject({ onPm: 1, unknown: 1 });
  });

  it('says when production can name no PM: a Sunday', async () => {
    let sunday = day;
    while (new Date(`${sunday}T00:00:00Z`).getUTCDay() !== 0) sunday = addDays(sunday, 1);
    expect((await read(sunday)).workingDay).toBe(false);
  });

  it('refuses a day that is not one, and shows another plant nothing of this one', async () => {
    expect((await get('head', '2026-02-31')).statusCode).toBe(422);
    const other = await read(day, 'b-admin');
    expect([other.items, other.people]).toEqual([[], []]);
    expect(B).not.toBe(A);
  });

  it('is read by whoever reads the planned PM dates, and by nobody else', async () => {
    for (const role of ['admin', 'head', 'plant_head', 'supervisor', 'technician', 'operator'])
      expect((await get(role, day)).statusCode, role).toBe(
        (await f.call('GET', '/api/v1/pm/occurrences', f.tokens[role]!)).statusCode,
      );
  });
});
