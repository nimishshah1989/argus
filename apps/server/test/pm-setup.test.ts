// ADR 0278, second addendum (Nimish, 23 Dec): the PM setup of one machine kind. One read shows the full PM and every
// other type with who has it and when it comes next; one save leaves machines out with a reason and sets first dates,
// all or none; a full PM given a first date keeps planning itself; a type the bigger PM covers moves on with it.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addDays, type PmSetupReply, type PmTypeReply } from '@uptimo/shared';
import { runPmAdvance } from '../src/modules/pm/index.js';
import { A, SEG_A, startFixture, type Fixture, type Res } from './plant-settings-fixture.js';

const SETUP = '/api/v1/pm/setup';
let f: Fixture;
let today = '';
let codes = 0;

const call = (method: string, url: string, role: string, payload?: object) =>
  f.call(method, url, f.tokens[role]!, payload);
const errorOf = (res: Res) => res.json().error as { code: string; field?: string; message: string };
async function ok<T = unknown>(res: Promise<Res>, status = 200): Promise<T> {
  const done = await res;
  expect(done.statusCode, done.body).toBe(status);
  return done.json() as T;
}
async function machine(category: string): Promise<{ id: string; code: string }> {
  codes += 1;
  const code = `SU-${String(codes).padStart(2, '0')}`;
  const row = await f.admin.query(
    `INSERT INTO machine (tenant_id, code, segment_id, cell, category)
     VALUES ($1, $2, $3, 'Cell 1', $4) RETURNING id`,
    [A, code, SEG_A, category],
  );
  return { id: row.rows[0].id as string, code };
}
async function plan(target: { machineId?: string; category?: string }, days = 182) {
  const row = await f.admin.query(
    `INSERT INTO pm_plan (tenant_id, machine_id, category, title, interval_days, checklist)
     VALUES ($1, $2, $3, 'Preventive maintenance', $4, $5) RETURNING id`,
    [
      A,
      target.machineId ?? null,
      target.category ?? null,
      days,
      JSON.stringify([{ id: '1', kind: 'tick', point: 1, label: 'Oil level' }]),
    ],
  );
  return row.rows[0].id as string;
}
const type = (fields: object) =>
  ok<PmTypeReply>(
    call('POST', '/api/v1/settings/pm-types', 'admin', { intervalDays: 7, ...fields }),
    201,
  );
const setup = (category: string, role = 'head') =>
  ok<PmSetupReply>(call('GET', `${SETUP}?category=${encodeURIComponent(category)}`, role));
const save = (typeId: string, machines: object[], role = 'head') =>
  call('PUT', `${SETUP}/${typeId}`, role, { machines });
const lineOf = (reply: PmSetupReply, machineId: string, typeId: string | null) =>
  reply.machines
    .find((one) => one.id === machineId)
    ?.pms.find((pm) => (pm.typeId ?? null) === typeId);
const advance = (now: Date) =>
  runPmAdvance(f.db.app, { now, boss: null, tenantId: A, allowFakeClock: true });
const open = async (machineId: string, typeId: string | null) =>
  (
    await f.admin.query(
      `SELECT o.planned_on::text AS day FROM pm_occurrence o JOIN pm_plan p ON p.id = o.pm_plan_id
        WHERE o.machine_id = $1 AND p.pm_type_id IS NOT DISTINCT FROM $2::uuid
          AND o.state NOT IN ('done', 'missed', 'cancelled') ORDER BY o.planned_on`,
      [machineId, typeId],
    )
  ).rows.map((row) => row.day as string);
/** The machine's open date of this PM, done on a day, as its job's close leaves it. */
async function doneOn(machineId: string, typeId: string | null, day: string): Promise<void> {
  await f.admin.query(
    `UPDATE pm_occurrence o SET state = 'done', done_on = $3, planned_on = $3, confirmed_at = now(), locked_at = now()
       FROM pm_plan p WHERE p.id = o.pm_plan_id AND o.machine_id = $1
        AND p.pm_type_id IS NOT DISTINCT FROM $2::uuid AND o.state NOT IN ('done', 'missed', 'cancelled')`,
    [machineId, typeId, day],
  );
  await f.admin.query(
    `UPDATE pm_plan SET last_done_on = $3 WHERE machine_id = $1 AND pm_type_id IS NOT DISTINCT FROM $2::uuid`,
    [machineId, typeId, day],
  );
}
/** The next Monday at least `n` days ahead: always a working day, whatever day the tests run on. */
function monday(n: number): string {
  let day = addDays(today, n);
  while (new Date(`${day}T00:00:00Z`).getUTCDay() !== 1) day = addDays(day, 1);
  return day;
}

beforeAll(async () => {
  f = await startFixture();
  today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}, 240_000);
afterAll(async () => {
  await f?.stop();
});

describe('the setup of one kind', () => {
  it('shows the full PM, the types and every machine, to whoever plans PMs', async () => {
    const one = await machine('Read A');
    const own = await machine('Read A');
    await machine('Read B');
    await plan({ category: 'Read A' });
    await plan({ machineId: own.id }, 91);
    const weekly = await type({ name: 'Read weekly', categories: ['Read A'] });
    const daily = await type({
      ...{ name: 'Read daily', categories: ['Read A'], intervalDays: 1, doneBy: 'operator' },
    });
    await advance(new Date());
    const reply = await setup('Read A');
    expect(reply.kinds).toContainEqual({ name: 'Read A', machines: 2 });
    expect(reply.full).toMatchObject({ intervalDays: 182, checklist: [{ label: 'Oil level' }] });
    expect(reply.types.map((one) => one.name)).toEqual(['Read daily', 'Read weekly']);
    expect(reply.machines.map((one) => one.code)).toEqual([one.code, own.code]);
    expect(lineOf(reply, own.id, null)).toMatchObject({ ownDays: 91, planned: false });
    expect(lineOf(reply, one.id, null)).toMatchObject({ ownDays: null });
    expect(lineOf(reply, one.id, weekly.id)).toMatchObject({ active: true, planned: true });
    // a check has no planned day
    expect(lineOf(reply, one.id, daily.id)).toMatchObject({ nextOn: null, planned: false });
    expect(reply.canEditTypes).toBe(false);
    expect((await setup('Read A', 'admin')).canEditTypes).toBe(true);
    for (const role of ['technician', 'operator', 'supervisor'])
      expect((await call('GET', SETUP, role)).statusCode, role).toBe(403);
    expect(
      (await save(weekly.id, [{ machineId: one.id, active: true }], 'technician')).statusCode,
    ).toBe(403);
  });
});

describe('machines left out of a type', () => {
  it('needs a reason, takes the date away, and gives both back when taken in again', async () => {
    const one = await machine('Out A');
    const two = await machine('Out A');
    const weekly = await type({ name: 'Out weekly', categories: ['Out A'] });
    await advance(new Date());
    expect(await open(one.id, weekly.id)).toHaveLength(1);

    // one bad entry refuses the whole save
    const bare = await save(weekly.id, [
      { machineId: two.id, active: false, offReason: 'Used once a month' },
      { machineId: one.id, active: false },
    ]);
    expect(bare.statusCode, bare.body).toBe(422);
    expect(errorOf(bare)).toMatchObject({ field: 'offReason' });
    expect(errorOf(bare).message).toContain(one.code);
    expect(lineOf(await setup('Out A'), two.id, weekly.id)?.active).toBe(true);

    const out = { machineId: one.id, active: false, offReason: 'Full PM only' };
    expect(await ok(save(weekly.id, [out]))).toEqual({ changed: 1 });
    expect(lineOf(await setup('Out A'), one.id, weekly.id)).toEqual({
      ...{ typeId: weekly.id, active: false, offReason: 'Full PM only', ownDays: null },
      ...{ nextOn: null, planned: false },
    });
    expect(await open(one.id, weekly.id)).toEqual([]);
    expect(await open(two.id, weekly.id)).toHaveLength(1);

    await ok(save(weekly.id, [{ machineId: one.id, active: true }]));
    expect(lineOf(await setup('Out A'), one.id, weekly.id)).toMatchObject({
      ...{ active: true, offReason: null, planned: true },
    });
    const log = await f.admin.query(
      `SELECT after FROM audit_log WHERE entity_id = $1 AND action = 'machine.pm_type' ORDER BY at`,
      [one.id],
    );
    expect(log.rows.map((row) => row.after.offReason)).toEqual(['Full PM only', null]);
  });

  it('asks the reason on the machine page too, and never leaves out the full PM', async () => {
    const one = await machine('Out B');
    await plan({ machineId: one.id });
    const weekly = await type({ name: 'Out page', categories: ['Out B'] });
    const url = `/api/v1/machines/${one.id}/pm-types/${weekly.id}`;
    expect((await call('PUT', url, 'head', { active: false })).statusCode).toBe(422);
    await ok(call('PUT', url, 'head', { active: false, offReason: 'Under AMC' }));
    expect(lineOf(await setup('Out B'), one.id, weekly.id)?.offReason).toBe('Under AMC');
    const full = await save('full', [{ machineId: one.id, active: false, offReason: 'No' }]);
    expect(full.statusCode).toBe(422);
  });
});

describe('first dates', () => {
  it('moves the next date, and the rounds after it follow', async () => {
    const one = await machine('Date A');
    const weekly = await type({ name: 'Date weekly', categories: ['Date A'] });
    await advance(new Date());
    const day = monday(20);
    await ok(save(weekly.id, [{ machineId: one.id, nextOn: day }]));
    expect(await open(one.id, weekly.id)).toEqual([day]);
    // the same day again changes nothing
    expect(await ok(save(weekly.id, [{ machineId: one.id, nextOn: day }]))).toEqual({ changed: 0 });
    await doneOn(one.id, weekly.id, day);
    await advance(new Date(`${addDays(day, 1)}T04:00:00Z`));
    expect(await open(one.id, weekly.id)).toEqual([addDays(day, 7)]);
  });

  it('refuses a day behind and a day for a check, and writes nothing', async () => {
    const one = await machine('Date B');
    const weekly = await type({ name: 'Date past', categories: ['Date B'] });
    const daily = await type({ name: 'Date daily', categories: ['Date B'], intervalDays: 1 });
    await advance(new Date());
    const before = await open(one.id, weekly.id);
    const past = await save(weekly.id, [{ machineId: one.id, nextOn: addDays(today, -1) }]);
    expect(errorOf(past)).toMatchObject({ field: 'nextOn' });
    const check = await save(daily.id, [{ machineId: one.id, nextOn: monday(3) }]);
    expect(check.statusCode).toBe(422);
    expect(await open(one.id, weekly.id)).toEqual(before);
  });

  it('starts a full PM once, and from then on each next one plans itself on a free day', async () => {
    const one = await machine('Full A');
    const two = await machine('Full A');
    const kind = await plan({ category: 'Full A' }, 28);
    const day = monday(3);
    await ok(
      save('full', [
        { machineId: one.id, nextOn: day },
        { machineId: two.id, nextOn: day },
      ]),
    );
    expect(await open(one.id, null)).toEqual([day]);
    // the machine now has a plan of its own that still reads the kind's points
    const own = await f.admin.query(
      `SELECT interval_days, checklist, starts_on::text AS starts_on FROM pm_plan WHERE machine_id = $1`,
      [one.id],
    );
    expect(own.rows).toEqual([{ interval_days: 28, checklist: [], starts_on: day }]);
    expect((await setup('Full A')).full?.planId).toBe(kind);

    await doneOn(one.id, null, day);
    await doneOn(two.id, null, day);
    await advance(new Date(`${addDays(day, 1)}T04:00:00Z`));
    const next = [...(await open(one.id, null)), ...(await open(two.id, null))].sort();
    expect(next).toEqual([addDays(day, 28), addDays(day, 29)]);
  });

  it('leaves a full PM alone until somebody starts it', async () => {
    const one = await machine('Full B');
    await plan({ machineId: one.id }, 28);
    await advance(new Date());
    expect(await open(one.id, null)).toEqual([]);
  });
});

describe('a type the bigger PM covers', () => {
  it('moves on from the day the full PM was done, and one that is not covered stays', async () => {
    const one = await machine('Cover A');
    await plan({ machineId: one.id });
    const fields = { categories: ['Cover A'], intervalDays: 28 };
    const covered = await type({ ...fields, name: 'Cover monthly', coveredByBigger: true });
    const apart = await type({ ...fields, name: 'Apart monthly' });
    await advance(new Date());
    const day = monday(1);
    const soon = addDays(day, 2);
    await ok(save('full', [{ machineId: one.id, nextOn: day }]));
    await f.admin.query(
      `UPDATE pm_occurrence o SET planned_on = $2 FROM pm_plan p
        WHERE p.id = o.pm_plan_id AND p.pm_type_id = ANY($3) AND o.machine_id = $1`,
      [one.id, soon, [covered.id, apart.id]],
    );
    await doneOn(one.id, null, day);
    const after = new Date(`${addDays(day, 1)}T04:00:00Z`);
    await advance(after);
    expect(await open(one.id, covered.id)).toEqual([addDays(day, 28)]);
    expect(await open(one.id, apart.id)).toEqual([soon]);
    // a planner who wants it sooner after all is not overruled the next night
    const wanted = addDays(day, 14);
    await ok(save(covered.id, [{ machineId: one.id, nextOn: wanted }]));
    await advance(after);
    expect(await open(one.id, covered.id)).toEqual([wanted]);
  });
});
