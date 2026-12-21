// ADR 0098: the next-best days for a planned PM whose date production refuses. One plant where the days nearest the
// refused Wednesday are taken one by one: by a PM in the same cell, by the daily limit, by the only maintenance
// person being on another PM or away, by the machine being down and by a PM job that belongs to no date. Then who may
// ask, and another plant.
import { withTenant } from '@uptimo/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addDays, pmNextBestReplySchema, type PmNextBestReply } from '@uptimo/shared';
import { setRosterAvailability } from '../src/modules/pm/index.js';
import { pmNextBestFor } from '../src/modules/pm/next-best.js';
import {
  A,
  M_FREE,
  PASSWORD,
  SEG_A,
  startFixture,
  type Fixture,
  type Res,
} from './plant-settings-fixture.js';

const BASE = '/api/v1/pm/occurrences';
const ZONE = 'Asia/Kolkata';

let f: Fixture;
let today = '';
/** The refused date: the first Wednesday at least 20 days ahead, so every day near it is still to come. */
let wed = '';
let id = '';
let technician = '';
let otherCellToken = '';
const at = (shift: number): string => addDays(wed, shift);

const nextBest = (occurrenceId: string, role = 'supervisor'): Promise<Res> =>
  f.call('GET', `${BASE}/${occurrenceId}/next-best`, f.tokens[role]!);

async function suggested(role = 'supervisor'): Promise<PmNextBestReply> {
  const res = await nextBest(id, role);
  expect(res.statusCode, res.body).toBe(200);
  expect(pmNextBestReplySchema.safeParse(res.json()).success, res.body).toBe(true);
  return res.json() as PmNextBestReply;
}

async function machine(code: string, cell: string): Promise<string> {
  const row = await f.admin.query(
    'INSERT INTO machine (tenant_id, code, segment_id, cell) VALUES ($1, $2, $3, $4) RETURNING id',
    [A, code, SEG_A, cell],
  );
  return row.rows[0].id as string;
}

async function plan(machineId: string, intervalDays: number): Promise<void> {
  await f.admin.query(
    `INSERT INTO pm_plan (tenant_id, machine_id, title, interval_days, last_done_on)
     VALUES ($1, $2, 'Preventive maintenance', $3, '2026-01-01')`,
    [A, machineId, intervalDays],
  );
}

async function planned(machineId: string, plannedOn: string): Promise<string> {
  const res = await f.call('POST', BASE, f.tokens.head!, { machineId, plannedOn });
  expect(res.statusCode, res.body).toBe(200);
  return res.json().id as string;
}

async function post(url: string, role: string, payload: object = {}): Promise<void> {
  const res = await f.call('POST', url, f.tokens[role]!, payload);
  expect(res.statusCode, res.body).toBe(200);
}

beforeAll(async () => {
  f = await startFixture();
  today = new Intl.DateTimeFormat('en-CA', { timeZone: ZONE }).format(new Date());
  wed = addDays(today, 20);
  while (new Date(`${wed}T00:00:00Z`).getUTCDay() !== 3) wed = addDays(wed, 1);
  technician = (
    await f.admin.query('SELECT person_id FROM login WHERE tenant_id = $1 AND username = $2', [
      A,
      'plant-a-technician',
    ])
  ).rows[0].person_id as string;
  // One maintenance person in the plant: the technician. Everyone else is production for this test.
  await f.admin.query("UPDATE person SET team = 'production' WHERE tenant_id = $1 AND id <> $2", [
    A,
    technician,
  ]);
  const person = await f.admin.query(
    "INSERT INTO person (tenant_id, name, team) VALUES ($1, 'Person 9', 'production') RETURNING id",
    [A],
  );
  await f.admin.query(
    `INSERT INTO login (tenant_id, person_id, username, password_hash, role, shared, cell)
     SELECT tenant_id, $2, 'plant-a-supervisor-cell-9', password_hash, 'supervisor', false, 'Cell 9'
       FROM login WHERE tenant_id = $1 AND username = 'plant-a-supervisor'`,
    [A, person.rows[0].id],
  );
  const signedIn = await f.app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    headers: { host: 'plant-a.localhost', 'content-type': 'application/json' },
    payload: { username: 'plant-a-supervisor-cell-9', password: PASSWORD },
  });
  expect(signedIn.statusCode, signedIn.body).toBe(200);
  otherCellToken = signedIn.json().token as string;

  // A 36-day plan has a tolerance of 3 days: Sunday to Saturday around the refused Wednesday.
  await plan(M_FREE, 36);
  id = await planned(M_FREE, wed);
}, 180_000);

afterAll(async () => {
  setRosterAvailability();
  await f.stop();
});

describe('the next-best days for a refused PM date', () => {
  it('offers the nearest free working days when nothing is in the way', async () => {
    const reply = await suggested();
    expect(reply).toMatchObject({
      occurrenceId: id,
      refusedOn: wed,
      today,
      toleranceDays: 3,
      cap: 1,
      found: true,
      wide: false,
      reason: null,
      blockedBy: null,
    });
    // Thursday costs 10, Tuesday 11, Friday 20.
    expect(reply.suggestions.map((s) => s.day)).toEqual([at(1), at(-1), at(2)]);
    expect(reply.suggestions[0]).toEqual({
      day: at(1),
      shiftDays: 1,
      earlier: false,
      saturday: false,
      outsideTolerance: false,
      plantPms: 0,
      freePeople: 1,
    });
  });

  it('skips a day with a PM in the same cell, a day at the daily limit and a day nobody is free', async () => {
    // Thursday: another machine of Cell 1 has its PM.
    const sameCell = await machine('VC-41', 'Cell 1');
    await plan(sameCell, 182);
    await planned(sameCell, at(1));
    // Tuesday: a machine of another cell has its PM, confirmed, with the only technician on it.
    const otherCell = await machine('VC-42', 'Cell 9');
    await plan(otherCell, 182);
    const tuesday = await planned(otherCell, at(-1));
    await post(`${BASE}/${tuesday}/confirm`, 'plant_head');
    const put = await f.call('PUT', `${BASE}/${tuesday}/assignments`, f.tokens.head!, {
      assignments: [{ personId: technician, role: 'primary' }],
    });
    expect(put.statusCode, put.body).toBe(200);
    // Friday: the roster says the technician is away.
    setRosterAvailability(async (_tx, _tenantId, q) =>
      (q.personIds ?? [])
        .filter((personId) => personId === technician && q.from <= at(2) && q.to >= at(2))
        .map((personId) => ({
          personId,
          day: at(2),
          available: false,
          shiftCode: null,
          reason: 'leave' as const,
        })),
    );

    const reply = await suggested();
    expect(reply).toMatchObject({ found: true, wide: false });
    // Left inside the tolerance: Monday (2 days earlier, 21) and Saturday (3 days later, 33).
    expect(reply.suggestions).toEqual([
      {
        day: at(-2),
        shiftDays: -2,
        earlier: true,
        saturday: false,
        outsideTolerance: false,
        plantPms: 0,
        freePeople: 1,
      },
      {
        day: at(3),
        shiftDays: 3,
        earlier: false,
        saturday: true,
        outsideTolerance: false,
        plantPms: 0,
        freePeople: 1,
      },
    ]);
  });

  it('counts the technician’s other PM as nobody free once the daily limit leaves room', async () => {
    const ask = (cap: number) =>
      withTenant(f.db.app, A, (client) =>
        pmNextBestFor(client, {
          tenantId: A,
          id,
          actor: { role: 'head', loginId: 'test', personId: null, shared: false, cell: null },
          now: new Date(),
          cap,
        }),
      ) as Promise<PmNextBestReply>;
    // With room for three PMs a day only the cell, the roster and the technician's own PM take a day: Tuesday is
    // not at the limit, but its one PM has the only technician.
    const roomy = await ask(3);
    expect(roomy.suggestions.map((s) => s.day)).toEqual([at(-2), at(3)]);
    // Without the roster Friday comes back, and Tuesday still does not.
    setRosterAvailability();
    expect((await ask(3)).suggestions.map((s) => s.day)).toEqual([at(2), at(-2), at(3)]);
  });

  it('skips the days an open breakdown keeps the machine down, and counts a PM job without a date', async () => {
    // The machine is down and expected back on the Monday: that day and every day before it are out.
    await f.admin.query(
      `INSERT INTO ticket (tenant_id, ref, kind, status, machine_id, problem, reported_at, severity,
                           expected_back_at)
       VALUES ($1, 'BD-9001', 'stopped', 'waiting', $2, 'Spindle noise', now(), 'S3', $3)`,
      [A, M_FREE, `${at(-2)}T06:30:00Z`],
    );
    expect((await suggested()).suggestions.map((s) => s.day)).toEqual([at(2), at(3)]);

    // Friday and Saturday: PM jobs raised without a planned date, on machines of another cell.
    for (const [ref, code, day] of [
      ['WR-9001', 'VC-43', at(2)],
      ['WR-9002', 'VC-44', at(3)],
    ] as const)
      await f.admin.query(
        `INSERT INTO ticket (tenant_id, ref, kind, status, machine_id, problem, reported_at, severity,
                             raised_channel, task_expected_on)
         VALUES ($1, $2, 'general', 'open', $3, 'PM due', now(), 'S3', 'pm', $4)`,
        [A, ref, await machine(code, 'Cell 9'), day],
      );
    const wide = await suggested();
    // Nothing inside the tolerance is left, so three times the tolerance is searched: the next Monday to Wednesday.
    expect(wide).toMatchObject({ found: true, wide: true });
    expect(wide.suggestions.map((s) => [s.day, s.shiftDays, s.outsideTolerance])).toEqual([
      [at(5), 5, true],
      [at(6), 6, true],
      [at(7), 7, true],
    ]);
  });

  it('says what took the days when none is free', async () => {
    // Nobody is free on any day: the roster has the technician away throughout.
    setRosterAvailability(async (_tx, _tenantId, q) => {
      const rows = [];
      for (let day = q.from; day <= q.to; day = addDays(day, 1))
        rows.push({
          personId: technician,
          day,
          available: false,
          shiftCode: null,
          reason: 'leave' as const,
        });
      return rows;
    });
    const reply = await suggested();
    expect(reply).toMatchObject({ found: false, wide: true, suggestions: [], reason: 'all_taken' });
    // Nine days either side of the Wednesday hold 16 working days. The Monday and the 6 before it are down,
    // Thursday is the cell's, Tuesday, Friday and Saturday are at the limit, and the last 5 have nobody.
    expect(reply.blockedBy).toEqual({
      machine_down: 7,
      machine_pm_near: 0,
      cell_busy: 1,
      day_full: 3,
      nobody_free: 5,
    });
    setRosterAvailability();
  });
});

describe('who may ask', () => {
  it('everyone who reads the dates, but a supervisor of another cell is refused', async () => {
    for (const role of ['technician', 'supervisor', 'head', 'plant_head', 'admin'])
      expect((await nextBest(id, role)).statusCode, role).toBe(200);
    expect((await nextBest(id, 'operator')).statusCode).toBe(403);
    const other = await f.call('GET', `${BASE}/${id}/next-best`, otherCellToken);
    expect(other.statusCode, other.body).toBe(403);
  });

  it('answers 404 for an unknown date and for another plant', async () => {
    expect((await nextBest('00000000-0000-4000-8000-000000000000')).statusCode).toBe(404);
    const other = await f.call('GET', `${BASE}/${id}/next-best`, f.tokens['b-admin']!);
    expect(other.statusCode).toBe(404);
  });

  it('has nothing to offer for a date that can no longer be given another day', async () => {
    const machineId = await machine('VC-45', 'Cell 1');
    await plan(machineId, 182);
    const gone = await planned(machineId, addDays(wed, 60));
    await post(`${BASE}/${gone}/cancel`, 'head');
    expect((await nextBest(gone)).statusCode).toBe(409);
  });

  it('leaves propose-date free: production may still name a day that was not offered', async () => {
    const offered = (await suggested()).suggestions.map((s) => s.day);
    const own = at(12);
    expect(offered).not.toContain(own);
    await post(`${BASE}/${id}/propose-date`, 'supervisor', { plannedOn: own });
    expect((await suggested()).refusedOn).toBe(own);
  });
});
