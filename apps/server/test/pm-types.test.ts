// ADR 0278, Bhaven's PM30 and PM31: a machine has other PMs beside the full one. The admin keeps the company's list; a
// machine takes the types of its category and may set its own frequency and time; the nightly run puts the next date of
// each on the calendar; its job carries the type's own checklist; and the full PM's dates and figures do not move.
import { withTenant } from '@uptimo/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  addDays,
  type MachinePmTypesReply,
  type PmCalendarReply,
  type PmFiguresReply,
  type PmOccurrenceDetailReply,
  type PmOccurrenceReply,
  type PmUpcomingReply,
  type PmTypeReply,
} from '@uptimo/shared';
import { runPmAdvance } from '../src/modules/pm/index.js';
import { syncPmTypePlans } from '../src/modules/plant/index.js';
import {
  A,
  B,
  M_B,
  SEG_A,
  startFixture,
  type Fixture,
  type Res,
} from './plant-settings-fixture.js';

const TYPES = '/api/v1/settings/pm-types';
const TICK = { id: '1', kind: 'tick', point: 1, label: 'Check the coolant level', mandatory: true };
const ONE_REPORT = { total: 1, undone: [], readings: {}, comments: null, doneBy: null };

let f: Fixture;
let today = '';
let codes = 0;
let keys = 0;

const call = (method: string, url: string, role: string, payload?: object) =>
  f.call(method, url, f.tokens[role]!, payload);
const errorOf = (res: Res) => res.json().error as { code: string; field?: string; message: string };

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
    [A, `TY-${String(codes).padStart(2, '0')}`, SEG_A, category],
  );
  return row.rows[0].id as string;
}

/** The machine's full PM, last done today so nothing of it is due. */
async function fullPlan(machineId: string): Promise<string> {
  const row = await f.admin.query(
    `INSERT INTO pm_plan (tenant_id, machine_id, title, interval_days, last_done_on)
     VALUES ($1, $2, 'Preventive maintenance', 182, $3) RETURNING id`,
    [A, machineId, today],
  );
  return row.rows[0].id as string;
}

const type = (fields: object) =>
  ok<PmTypeReply>(call('POST', TYPES, 'admin', { intervalDays: 7, ...fields }), 201);
const typesOf = async (machineId: string) =>
  (await ok<MachinePmTypesReply>(call('GET', `/api/v1/machines/${machineId}/pm-types`, 'head')))
    .items;
const advance = (now = new Date()) =>
  runPmAdvance(f.db.app, { now, boss: null, tenantId: A, allowFakeClock: true });
const datesOf = async (machineId: string) =>
  (
    await f.admin.query(
      `SELECT o.id, o.state, o.planned_on::text AS planned_on, o.ticket_id, p.pm_type_id
         FROM pm_occurrence o JOIN pm_plan p ON p.id = o.pm_plan_id
        WHERE o.machine_id = $1 ORDER BY o.created_at, o.id`,
      [machineId],
    )
  ).rows as Array<{ id: string; state: string; planned_on: string; pm_type_id: string | null }>;

/** The day the machine's weekly round is due now, so a start is inside its window. */
const dueNow = (machineId: string, typeId: string) =>
  f.admin.query(
    `UPDATE pm_plan SET created_at = now() - interval '7 days' WHERE machine_id = $1 AND pm_type_id = $2`,
    [machineId, typeId],
  );

beforeAll(async () => {
  f = await startFixture();
  today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}, 240_000);

afterAll(async () => {
  await f?.stop();
});

describe('the company list', () => {
  it('is the admin’s to change, and a type needs a machine category', async () => {
    expect((await call('POST', TYPES, 'head', { name: 'X', intervalDays: 7 })).statusCode).toBe(
      403,
    );
    const none = await call('POST', TYPES, 'admin', { name: 'No category', intervalDays: 7 });
    expect(none.statusCode).toBe(422);
    expect(errorOf(none).field).toBe('categories');
    await type({ name: 'Weekly check', categories: ['List A'] });
    const twice = await call('POST', TYPES, 'admin', {
      name: ' weekly CHECK ',
      intervalDays: 7,
      categories: ['List A'],
    });
    expect(twice.statusCode).toBe(409);
  });

  it('gives every machine of the category the type at once, and no other machine', async () => {
    const mine = await machine('Reach A');
    const other = await machine('Reach B');
    await fullPlan(mine);
    await type({
      name: 'Three point check',
      categories: ['Reach A'],
      standardMinutes: 15,
      checklist: [TICK],
    });
    const items = await typesOf(mine);
    expect(items.map((item) => item.name)).toEqual(['Preventive maintenance', 'Three point check']);
    expect(items[0]).toMatchObject({ typeId: null, askProduction: true, intervalDays: 182 });
    expect(items[1]).toMatchObject({ intervalDays: 7, standardMinutes: 15, checklist: [TICK] });
    expect(await typesOf(other)).toEqual([]);
  });

  it('is one plant’s own', async () => {
    await type({ name: 'Only plant A', categories: ['VMC'] });
    const theirs = await f.call('GET', TYPES, f.tokens['b-admin']!);
    expect(theirs.body).not.toContain('Only plant A');
    const rows = await withTenant(f.db.app, B, (tx) => tx.query('SELECT id FROM pm_type'));
    expect(rows.rows).toEqual([]);
    expect((await call('GET', `/api/v1/machines/${M_B}/pm-types`, 'head')).statusCode).toBe(404);
  });
});

describe('one machine’s own figures', () => {
  it('keeps the machine’s frequency and time when the type changes, and goes back when cleared', async () => {
    const one = await machine('Own A');
    const two = await machine('Own A');
    const made = await type({ name: 'Own figures', categories: ['Own A'], standardMinutes: 30 });
    const url = `/api/v1/machines/${one}/pm-types/${made.id}`;
    await ok(call('PUT', url, 'head', { intervalDays: 14, standardMinutes: 45 }));
    await ok(call('PUT', `${TYPES}/${made.id}`, 'admin', { intervalDays: 10 }));
    expect((await typesOf(one))[0]).toMatchObject({
      intervalDays: 14,
      standardMinutes: 45,
      standard: { intervalDays: 10, standardMinutes: 30 },
    });
    expect((await typesOf(two))[0]).toMatchObject({ intervalDays: 10, standardMinutes: 30 });
    await ok(call('PUT', url, 'head', { intervalDays: null, standardMinutes: null }));
    expect((await typesOf(one))[0]).toMatchObject({ intervalDays: 10, standardMinutes: 30 });
  });

  it('does not change a shared type from one machine, and a technician changes nothing', async () => {
    const one = await machine('Own B');
    const made = await type({ name: 'Shared', categories: ['Own B'] });
    const url = `/api/v1/machines/${one}/pm-types/${made.id}`;
    const renamed = await call('PUT', url, 'head', { name: 'Mine' });
    expect(renamed.statusCode).toBe(422);
    expect(errorOf(renamed).field).toBe('name');
    expect((await call('PUT', url, 'technician', { intervalDays: 9 })).statusCode).toBe(403);
  });

  it('takes a type of its own, which the head can edit whole and switch off', async () => {
    const one = await machine('Own C');
    const url = `/api/v1/machines/${one}/pm-types`;
    const items = (
      await ok<MachinePmTypesReply>(
        call('POST', url, 'head', { name: 'Belt', intervalDays: 30 }),
        201,
      )
    ).items;
    expect(items[0]).toMatchObject({ name: 'Belt', onlyHere: true, active: true });
    const own = `${url}/${items[0]!.typeId}`;
    await ok(call('PUT', own, 'head', { name: 'Belt and pulley', intervalDays: 60 }));
    await ok(call('PUT', own, 'head', { active: false, offReason: 'Not needed here' }));
    expect((await typesOf(one))[0]).toMatchObject({
      name: 'Belt and pulley',
      intervalDays: 60,
      active: false,
    });
  });
});

describe('the calendar', () => {
  it('spreads the first dates of a type over its first round, and a second run adds nothing', async () => {
    const ids: string[] = [];
    for (let n = 0; n < 6; n += 1) ids.push(await machine('Spread'));
    await type({ name: 'Spread out', categories: ['Spread'], intervalDays: 28 });
    await advance();
    const days = await Promise.all(
      ids.map(async (id) => (await datesOf(id)).map((d) => d.planned_on)),
    );
    expect(days.every((list) => list.length === 1)).toBe(true);
    const flat = days.flat();
    expect(new Set(flat).size).toBeGreaterThanOrEqual(5);
    expect(flat.every((day) => day > today && day <= addDays(today, 30))).toBe(true);
    expect(flat.every((day) => new Date(`${day}T00:00:00Z`).getUTCDay() !== 0)).toBe(true);
    await advance();
    for (const id of ids) expect(await datesOf(id)).toHaveLength(1);
    expect(await withTenant(f.db.app, A, (tx) => syncPmTypePlans(tx, A))).toBe(0);
  });

  it('counts a check per day and makes no date and no job of it', async () => {
    const one = await machine('Daily');
    await machine('Daily');
    await type({ name: 'Daily check', categories: ['Daily'], intervalDays: 1, doneBy: 'operator' });
    await advance();
    expect(await datesOf(one)).toEqual([]);
    const reply = await ok<PmCalendarReply>(
      call('GET', `/api/v1/pm/calendar?from=${today}&to=${addDays(today, 6)}`, 'head'),
    );
    const daily = (reply.checks ?? []).filter((c) => c.name === 'Daily check');
    expect(daily.length).toBe(6);
    expect(daily.every((c) => c.machines === 2)).toBe(true);
    expect(reply.items.some((i) => i.machineId === one)).toBe(false);
  });

  it('withdraws an untouched date when the machine switches the type off', async () => {
    const one = await machine('Off');
    const made = await type({ name: 'Switched off', categories: ['Off'] });
    await advance();
    expect((await datesOf(one)).map((d) => d.state)).toEqual(['locked']);
    await ok(
      call('PUT', `/api/v1/machines/${one}/pm-types/${made.id}`, 'head', {
        active: false,
        offReason: 'Not needed here',
      }),
    );
    await advance();
    expect((await datesOf(one)).map((d) => d.state)).toEqual(['cancelled']);
  });
});

describe('the job', () => {
  const post = (url: string, role: string, payload: object) => {
    keys += 1;
    return f.app.inject({
      method: 'POST',
      url,
      headers: {
        host: 'plant-a.localhost',
        'content-type': 'application/json',
        authorization: `Bearer ${f.tokens[role]!}`,
        'idempotency-key': `pmt-${keys}`,
      },
      payload,
    });
  };

  it('starts from its date without asking production, shows its own points, and plans the next round', async () => {
    const one = await machine('Job');
    const full = await fullPlan(one);
    const made = await type({
      name: 'Weekly round',
      categories: ['Job'],
      standardMinutes: 20,
      checklist: [TICK],
    });
    await dueNow(one, made.id);
    await advance();
    const [date] = await datesOf(one);
    const read = await ok<PmOccurrenceDetailReply>(
      call('GET', `/api/v1/pm/occurrences/${date!.id}`, 'head'),
    );
    expect(read).toMatchObject({ typeName: 'Weekly round', standardMinutes: 20, direct: true });
    const floor = await ok<PmUpcomingReply>(call('GET', '/api/v1/pm/upcoming', 'technician'));
    expect(floor.items.find((i) => i.id === date!.id)?.typeName).toBe('Weekly round');
    // Nobody is asked, so it reads Scheduled from the day it is made, and a move keeps it so.
    expect(read.stage).toBe('locked');
    const later = addDays(today, 1);
    const day = new Date(`${later}T00:00:00Z`).getUTCDay() === 0 ? addDays(today, 2) : later;
    const moved = await ok<PmOccurrenceDetailReply>(
      call('POST', `/api/v1/pm/occurrences/${date!.id}/move`, 'head', { plannedOn: day }),
    );
    expect(moved).toMatchObject({ stage: 'locked', plannedOn: day });
    await ok(
      call('POST', `/api/v1/pm/occurrences/${date!.id}/move`, 'head', {
        plannedOn: date!.planned_on,
      }),
    );

    await ok(call('POST', `/api/v1/pm/occurrences/${date!.id}/start`, 'technician', {}));
    const ticket = (await datesOf(one))[0] as unknown as { ticket_id: string };
    const started = await post(`/api/v1/tickets/${ticket.ticket_id}/start`, 'technician', {});
    expect(started.statusCode, started.body).toBe(200);
    const job = await ok(call('GET', `/api/v1/tickets/${ticket.ticket_id}`, 'head'));
    expect(JSON.stringify(job)).toContain('Check the coolant level');
    expect(JSON.stringify(job)).toContain('Weekly round');

    const missed = await post(`/api/v1/tickets/${ticket.ticket_id}/close`, 'head', {
      kind: 'report',
      at: new Date().toISOString(),
      report: { pmReport: { ...ONE_REPORT, undone: ['1'] } },
    });
    expect(missed.statusCode).toBe(422);
    const closed = await post(`/api/v1/tickets/${ticket.ticket_id}/close`, 'head', {
      kind: 'report',
      at: new Date().toISOString(),
      report: { pmReport: ONE_REPORT },
    });
    expect(closed.statusCode, closed.body).toBe(200);
    await advance();
    const after = await datesOf(one);
    expect(after.map((d) => d.state)).toEqual(['done', 'locked']);
    expect(after[1]!.planned_on >= addDays(today, 7)).toBe(true);
    expect((await typesOf(one)).find((t) => t.typeId === made.id)?.lastDoneOn).toBe(today);
    // The full PM's clock is its own.
    const plan = await f.admin.query('SELECT last_done_on::text AS on FROM pm_plan WHERE id = $1', [
      full,
    ]);
    expect(plan.rows[0].on).toBe(today);
  });

  it('asks production first when the type says so', async () => {
    const one = await machine('Asks');
    const made = await type({ name: 'Asks first', categories: ['Asks'], askProduction: true });
    await dueNow(one, made.id);
    await advance();
    const [date] = await datesOf(one);
    const start = await call('POST', `/api/v1/pm/occurrences/${date!.id}/start`, 'head', {});
    expect(start.statusCode).toBe(409);
  });
});

describe('a type that stops asking production', () => {
  it('agrees the dates it had already put on the calendar', async () => {
    const one = await machine('Stops');
    const made = await type({ name: 'Stops asking', categories: ['Stops'], askProduction: true });
    await advance();
    expect((await datesOf(one)).map((d) => d.state)).not.toContain('locked');
    await ok(
      call('PUT', `/api/v1/settings/pm-types/${made.id}`, 'admin', { askProduction: false }),
    );
    await advance();
    expect((await datesOf(one)).map((d) => d.state)).toEqual(['locked']);
  });
});

describe('the full PM', () => {
  it('keeps its dates and its figures when a type is added', async () => {
    const one = await machine('Full');
    const plan = await fullPlan(one);
    const figures = () =>
      ok<PmFiguresReply>(
        call('GET', `/api/v1/pm/figures?from=${addDays(today, -365)}&to=${today}`, 'head'),
      );
    const before = await figures();
    const made = await type({ name: 'Beside the full', categories: ['Full'] });
    await dueNow(one, made.id);
    await advance();
    await f.admin.query(
      `UPDATE pm_occurrence SET state = 'missed' WHERE machine_id = $1 AND pm_plan_id <> $2`,
      [one, plan],
    );
    expect({ ...(await figures()), generatedAt: null }).toEqual({ ...before, generatedAt: null });
    const added = await ok<PmOccurrenceReply>(
      call('POST', '/api/v1/pm/occurrences', 'head', {
        machineId: one,
        plannedOn: addDays(today, 40),
      }),
    );
    expect(added.typeName).toBeUndefined();
    expect(added.planId).toBe(plan);
  });
});
