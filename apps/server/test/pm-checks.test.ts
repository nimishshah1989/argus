// ADR 0278, Bhaven's PM30: a check is ticked at the machine. It has no planned date and no job; one tick a day per
// machine and type; the calendar counts what was done; and what is not OK is named, never lost.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  addDays,
  type PmCalendarReply,
  type PmCheckItem,
  type PmChecksReply,
  type PmTypeReply,
} from '@uptimo/shared';
import { A, B, SEG_A, startFixture, type Fixture, type Res } from './plant-settings-fixture.js';

const CHECKS = '/api/v1/pm/checks';
const POINTS = [
  { id: '1', kind: 'tick', point: 1, label: 'Oil level' },
  { id: '2', kind: 'tick', point: 2, label: 'Air pressure' },
];

let f: Fixture;
let today = '';
let codes = 0;

const call = (method: string, url: string, role: string, payload?: object) =>
  f.call(method, url, f.tokens[role]!, payload);

async function ok<T = unknown>(res: Promise<Res>, status = 200): Promise<T> {
  const done = await res;
  expect(done.statusCode, done.body).toBe(status);
  return done.json() as T;
}

async function machine(category: string): Promise<string> {
  codes += 1;
  const row = await f.admin.query(
    `INSERT INTO machine (tenant_id, code, segment_id, cell, category)
     VALUES ($1, $2, $3, 'Cell 1', $4) RETURNING id`,
    [A, `CK-${String(codes).padStart(2, '0')}`, SEG_A, category],
  );
  return row.rows[0].id as string;
}

const daily = (category: string, fields: object = {}) =>
  ok<PmTypeReply>(
    call('POST', '/api/v1/settings/pm-types', 'admin', {
      name: `Daily ${category}`,
      categories: [category],
      intervalDays: 1,
      doneBy: 'operator',
      checklist: POINTS,
      ...fields,
    }),
    201,
  );
const listed = async (role: string, machineId: string) =>
  (await ok<PmChecksReply>(call('GET', CHECKS, role))).items.filter(
    (item) => item.machineId === machineId,
  );
const tick = (role: string, machineId: string, typeId: string, notOk: string[] = []) =>
  call('POST', CHECKS, role, { machineId, typeId, notOk });

beforeAll(async () => {
  f = await startFixture();
  today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}, 240_000);

afterAll(async () => {
  await f?.stop();
});

describe('a check at the machine', () => {
  it('waits on today’s list until it is ticked, then says who did it and what was not OK', async () => {
    const one = await machine('Tick');
    const type = await daily('Tick');
    expect(await listed('operator', one)).toMatchObject([
      { typeId: type.id, name: 'Daily Tick', done: null, points: [{ id: '1' }, { id: '2' }] },
    ]);
    const item = await ok<PmCheckItem>(tick('operator', one, type.id, ['2']));
    expect(item.done).toMatchObject({ notOk: ['Air pressure'] });
    expect(item.done!.by).not.toBe('');
    expect(await listed('operator', one)).toEqual([item]);
    const plan = await f.admin.query(
      'SELECT last_done_on::text AS day FROM pm_plan WHERE machine_id = $1 AND pm_type_id = $2',
      [one, type.id],
    );
    expect(plan.rows).toEqual([{ day: today }]);
  });

  it('is done once a day: a retry gives the same tick back, another person is told who did it', async () => {
    const one = await machine('Once');
    const type = await daily('Once');
    const first = await ok<PmCheckItem>(tick('operator', one, type.id, ['1']));
    expect(await ok<PmCheckItem>(tick('operator', one, type.id))).toEqual(first);
    const other = await tick('technician', one, type.id);
    expect(other.statusCode).toBe(409);
    expect((other.json().error as { message: string }).message).toContain(first.done!.by);
    const kept = await f.admin.query('SELECT points FROM pm_check WHERE machine_id = $1', [one]);
    expect(kept.rows).toHaveLength(1);
    expect(kept.rows[0].points[0]).toEqual({ id: '1', label: 'Oil level', ok: false });
  });

  it('keeps maintenance’s own check from the operator, and refuses a point it does not have', async () => {
    const one = await machine('Maint');
    const type = await daily('Maint', { doneBy: 'maintenance', intervalDays: 2 });
    expect(await listed('operator', one)).toEqual([]);
    expect((await tick('operator', one, type.id)).statusCode).toBe(404);
    expect(await listed('technician', one)).toHaveLength(1);
    expect((await tick('technician', one, type.id, ['9'])).statusCode).toBe(422);
    await ok(tick('technician', one, type.id));
  });

  it('is not listed for a job type, a switched-off type or another company', async () => {
    const one = await machine('Not here');
    const job = await daily('Not here', { doneBy: 'maintenance', intervalDays: 7 });
    expect(await listed('technician', one)).toEqual([]);
    expect((await tick('technician', one, job.id)).statusCode).toBe(404);
    const type = await daily('Not here', { name: 'Off' });
    await ok(
      call('PUT', `/api/v1/machines/${one}/pm-types/${type.id}`, 'head', {
        active: false,
        offReason: 'Not needed here',
      }),
    );
    expect(await listed('operator', one)).toEqual([]);
    const theirs = await f.call('GET', CHECKS, f.tokens['b-admin']!);
    expect((theirs.json() as PmChecksReply).items).toEqual([]);
    expect(B).not.toBe(A);
  });
});

describe('the calendar', () => {
  it('says how many machines were done today and on the days behind', async () => {
    const one = await machine('Count');
    await machine('Count');
    const type = await daily('Count');
    const yesterday = addDays(today, -1);
    await f.admin.query(
      `INSERT INTO pm_check (tenant_id, machine_id, pm_type_id, done_on, by_person_id, points)
       SELECT $1, $2, $3, $4, person_id, '[{"id":"1","label":"Oil level","ok":false}]'
         FROM login WHERE username = 'plant-a-operator'`,
      [A, one, type.id, yesterday],
    );
    await ok(tick('operator', one, type.id));
    const reply = await ok<PmCalendarReply>(
      call('GET', `/api/v1/pm/calendar?from=${yesterday}&to=${addDays(today, 2)}`, 'head'),
    );
    const mine = (reply.checks ?? []).filter((c) => c.typeId === type.id);
    expect(mine.find((c) => c.day === yesterday)).toMatchObject({ done: 1, notOk: 1 });
    expect(mine.find((c) => c.day === today)).toMatchObject({ done: 1, notOk: 0 });
    expect(mine.filter((c) => c.day > today).every((c) => c.done === undefined)).toBe(true);
  });
});
