// ADR 0095, the cases the review of the lifecycle spine asked about: a cell's shared supervisor phone, a generator job
// already open when a date starts, a start from confirmed, a date moved away and back, what the history carries, two
// moves to one day at the same moment, a person id in capitals, and a date whose job ended without telling it.
import { withTenant } from '@uptimo/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addDays } from '@uptimo/shared';
import { machinesWithOpenOccurrence, runPmAdvance } from '../src/modules/pm/index.js';
import { saveOccurrence, occurrenceById } from '../src/modules/pm/repo/occurrences.js';
import { lockPmSchedule, runPmGenerate } from '../src/modules/tickets/index.js';
import {
  A,
  PASSWORD,
  SEG_A,
  startFixture,
  type Fixture,
  type Res,
} from './plant-settings-fixture.js';

const BASE = '/api/v1/pm/occurrences';
const ZONE = 'Asia/Kolkata';

let f: Fixture;
let keyCounter = 0;
let today = '';
let machineCounter = 0;
const people: Record<string, string> = {};

const act = (id: string, command: string, role: string, payload: object = {}) =>
  f.call('POST', `${BASE}/${id}/${command}`, f.tokens[role]!, payload);
const get = (id: string, role = 'head') => f.call('GET', `${BASE}/${id}`, f.tokens[role]!);
const assign = (id: string, list: Array<{ personId: string; role: string }>) =>
  f.call('PUT', `${BASE}/${id}/assignments`, f.tokens.head!, { assignments: list });

async function ok(res: Promise<Res>): Promise<Record<string, unknown>> {
  const done = await res;
  expect(done.statusCode, done.body).toBe(200);
  return done.json() as Record<string, unknown>;
}

const advance = (now = new Date()) =>
  runPmAdvance(f.db.app, { now, boss: null, tenantId: A, allowFakeClock: true });
const generate = () =>
  runPmGenerate(f.db.app, {
    now: new Date(),
    tenantId: A,
    scheduledElsewhere: machinesWithOpenOccurrence,
  });

/** A machine of its own with a plan last done long ago, so no case meets another's dates or jobs. */
async function machine(cell = 'Cell 1'): Promise<string> {
  machineCounter += 1;
  const row = await f.admin.query(
    'INSERT INTO machine (tenant_id, code, segment_id, cell) VALUES ($1, $2, $3, $4) RETURNING id',
    [A, `RV-${machineCounter}`, SEG_A, cell],
  );
  const id = row.rows[0].id as string;
  await f.admin.query(
    `INSERT INTO pm_plan (tenant_id, machine_id, title, interval_days, last_done_on)
     VALUES ($1, $2, 'Preventive maintenance', 182, '2026-01-01')`,
    [A, id],
  );
  return id;
}

async function created(machineId: string, plannedOn: string): Promise<string> {
  const res = await ok(f.call('POST', BASE, f.tokens.head!, { machineId, plannedOn }));
  return res.id as string;
}

/** A date on a machine of its own, confirmed by production. */
async function confirmed(plannedOn = today, cell = 'Cell 1'): Promise<[string, string]> {
  const machineId = await machine(cell);
  const id = await created(machineId, plannedOn);
  await ok(act(id, 'confirm', 'plant_head'));
  return [id, machineId];
}

async function told(kind: string): Promise<string[]> {
  const rows = await f.admin.query(
    'SELECT person_id FROM notification WHERE tenant_id = $1 AND kind = $2 ORDER BY person_id',
    [A, kind],
  );
  return rows.rows.map((row) => row.person_id as string);
}

const pmTickets = async (machineId: string) =>
  (
    await f.admin.query(
      `SELECT id, status FROM ticket
        WHERE tenant_id = $1 AND machine_id = $2 AND raised_channel = 'pm' ORDER BY reported_at`,
      [A, machineId],
    )
  ).rows as Array<{ id: string; status: string }>;

function ticketPost(url: string, token: string, payload: object): Promise<Res> {
  keyCounter += 1;
  return f.app.inject({
    method: 'POST',
    url,
    headers: {
      host: 'plant-a.localhost',
      'content-type': 'application/json',
      authorization: `Bearer ${token}`,
      'idempotency-key': `pmr-${keyCounter}`,
    },
    payload,
  });
}

const history = async (id: string) => (await ok(get(id))).history as Array<Record<string, unknown>>;

async function person(name: string): Promise<string> {
  const row = await f.admin.query(
    "INSERT INTO person (tenant_id, name, team) VALUES ($1, $2, 'production') RETURNING id",
    [A, name],
  );
  return row.rows[0].id as string;
}

/** A shared supervisor phone of one cell, signed in with `actingPersonId` chosen (or with nobody). */
async function sharedSupervisor(cell: string, actingPersonId?: string): Promise<string> {
  const username = `plant-a-shared-supervisor-${cell.replace(' ', '-').toLowerCase()}`;
  await f.admin.query(
    `INSERT INTO login (tenant_id, person_id, username, password_hash, role, shared, cell)
     SELECT tenant_id, NULL, $2, password_hash, 'supervisor', true, $3
       FROM login WHERE tenant_id = $1 AND username = 'plant-a-supervisor'
     ON CONFLICT DO NOTHING`,
    [A, username, cell],
  );
  const res = await f.app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    headers: { host: 'plant-a.localhost', 'content-type': 'application/json' },
    payload: { username, password: PASSWORD, ...(actingPersonId ? { actingPersonId } : {}) },
  });
  expect(res.statusCode, res.body).toBe(200);
  return res.json().token as string;
}

beforeAll(async () => {
  f = await startFixture();
  today = new Intl.DateTimeFormat('en-CA', { timeZone: ZONE }).format(new Date());
  for (const role of ['technician', 'operator', 'supervisor', 'head', 'plant_head', 'admin'])
    people[role] = (
      await f.admin.query('SELECT person_id FROM login WHERE tenant_id = $1 AND username = $2', [
        A,
        `plant-a-${role}`,
      ])
    ).rows[0].person_id as string;
}, 180_000);

afterAll(async () => f.stop());

describe('a cell’s shared supervisor phone', () => {
  let cellOne = '';
  let cellNine = '';
  let onCellOne = '';
  let onCellNine = '';
  let id = '';

  it('gets the notice for a machine of its cell through the person using it; another cell’s phone does not', async () => {
    onCellOne = await person('Person 11');
    onCellNine = await person('Person 12');
    cellOne = await sharedSupervisor('Cell 1', onCellOne);
    cellNine = await sharedSupervisor('Cell 9', onCellNine);
    id = await created(await machine('Cell 1'), addDays(today, 5));

    expect(await advance()).toMatchObject({ notified: 1 });
    const noticed = await told('pm.notice');
    expect(noticed).toContain(onCellOne);
    expect(noticed).not.toContain(onCellNine);
    // A personal supervisor login has no cell and hears of every cell; so does the plant head.
    expect(noticed).toEqual([people.supervisor, people.plant_head, onCellOne].sort());
  });

  it('lists the dates, confirms one of its cell and names another day for a second', async () => {
    const list = await f.call('GET', `${BASE}?state=notified`, cellOne);
    expect(list.statusCode, list.body).toBe(200);
    expect((list.json().items as Array<{ id: string }>).map((row) => row.id)).toContain(id);

    const done = await f.call('POST', `${BASE}/${id}/confirm`, cellOne, {});
    expect(done.statusCode, done.body).toBe(200);
    expect(done.json()).toMatchObject({ state: 'confirmed', confirmedByPersonId: onCellOne });

    const second = await created(await machine('Cell 1'), addDays(today, 9));
    let other = addDays(today, 6);
    if (new Date(`${other}T00:00:00Z`).getUTCDay() === 0) other = addDays(other, 1);
    const named = await f.call('POST', `${BASE}/${second}/propose-date`, cellOne, {
      plannedOn: other,
      reason: 'The cell is free that day',
    });
    expect(named.statusCode, named.body).toBe(200);
    // An earlier working day than the one it replaces is production's to offer (ADR 0095 point 2).
    expect(named.json()).toMatchObject({ state: 'confirmed', plannedOn: other });
  });

  it('reads another cell’s date but may not answer for it', async () => {
    const second = await created(await machine('Cell 1'), addDays(today, 12));
    expect((await f.call('GET', `${BASE}/${second}`, cellNine)).statusCode).toBe(200);
    expect((await f.call('POST', `${BASE}/${second}/confirm`, cellNine, {})).statusCode).toBe(403);
  });

  it('is told nothing while nobody is chosen on it; the app asks who is using it first', async () => {
    await f.admin.query(
      `UPDATE session s SET revoked_at = now() FROM login l
        WHERE l.id = s.login_id AND l.shared AND l.role = 'supervisor' AND l.tenant_id = $1`,
      [A],
    );
    const nobody = await sharedSupervisor('Cell 1');
    await created(await machine('Cell 1'), addDays(today, 4));
    const before = (await told('pm.notice')).length;
    // This date and the one of the case above come inside the notice window on this run.
    expect(await advance()).toMatchObject({ notified: 2 });
    // Only the personal supervisor and the plant head are people to tell, for each of the two.
    expect((await told('pm.notice')).length).toBe(before + 4);
    const list = await f.call('GET', BASE, nobody);
    expect(list.statusCode, list.body).toBe(403);
    expect(list.json().error).toMatchObject({ code: 'choose_acting_person' });
  });
});

describe('a PM job the generator already raised', () => {
  it('is taken over by the date’s start instead of a second job', async () => {
    const machineId = await machine();
    expect(await generate()).toMatchObject({ raised: 1 });
    const [raised] = await pmTickets(machineId);
    const id = await created(machineId, today);
    await ok(act(id, 'confirm', 'supervisor'));
    await ok(act(id, 'lock', 'head'));

    // ADR 0276: the job opens on a person's start; the start takes over the job already open.
    await ok(act(id, 'start', 'head'));
    expect(await pmTickets(machineId)).toHaveLength(1);
    const row = await ok(get(id));
    expect(row).toMatchObject({ state: 'locked', stage: 'in_progress' });
    expect(row.ticket).toMatchObject({ id: raised!.id, status: 'open' });
  });

  it('is not raised while a start holds the plant’s PM schedule', async () => {
    await machine();
    let finished = false;
    let run: Promise<{ raised: number }> | null = null;
    await withTenant(f.db.app, A, async (client) => {
      await lockPmSchedule(client, A);
      run = generate().then((result) => {
        finished = true;
        return result;
      });
      await new Promise((resolve) => setTimeout(resolve, 400));
      expect(finished).toBe(false);
    });
    expect(await run!).toMatchObject({ raised: 1 });
  });
});

describe('a start from confirmed', () => {
  it('tells the people planned on the date, as a lock does', async () => {
    const [id] = await confirmed();
    expect(
      (
        await assign(id, [
          { personId: people.technician!, role: 'primary' },
          { personId: people.operator!, role: 'support' },
        ])
      ).statusCode,
    ).toBe(200);
    expect(await told('pm.assigned')).toEqual([]);
    const started = await ok(act(id, 'start', 'head'));
    expect(started).toMatchObject({ state: 'locked', stage: 'in_progress' });
    expect(await told('pm.assigned')).toEqual([people.technician, people.operator].sort());

    const entries = await history(id);
    const start = entries.find((entry) => entry.action === 'start');
    expect(start).toMatchObject({ ticketId: (started.ticket as { id: string }).id });
    const put = entries.find((entry) => entry.action === 'assign');
    expect(put).toMatchObject({
      assignmentsBefore: [],
      assignmentsAfter: [
        { personId: people.technician, role: 'primary' },
        { personId: people.operator, role: 'support' },
      ],
      unassignedPersonIds: [],
      ticketId: null,
    });
    expect(entries.find((entry) => entry.action === 'confirm')).toMatchObject({
      assignmentsBefore: null,
      assignmentsAfter: null,
    });
  });
});

describe('a date moved away and back to the same day', () => {
  it('raises no job on its day, and its history names who the move took off', async () => {
    const [id, machineId] = await confirmed();
    await ok(act(id, 'lock', 'head'));
    // ADR 0276: the run raises no job on the day; a person's start opens one.
    expect(await advance()).toMatchObject({ due: 0 });
    expect(await pmTickets(machineId)).toHaveLength(0);
    const started = await ok(act(id, 'start', 'head'));
    const first = started.ticket as { id: string };
    const cancelled = await ticketPost(`/api/v1/tickets/${first.id}/cancel`, f.tokens.head!, {
      reason: 'Raised by mistake',
    });
    expect(cancelled.statusCode, cancelled.body).toBe(200);
    expect(await advance()).toMatchObject({ due: 0 });

    await ok(act(id, 'unlock', 'head'));
    // A person of this case's own: the technician is on another PM of today.
    const planned = await person('Person 13');
    expect((await assign(id, [{ personId: planned, role: 'primary' }])).statusCode).toBe(200);
    const moved = await ok(act(id, 'move', 'head', { plannedOn: addDays(today, 3) }));
    // It keeps its people and the day it was due, so lateness still shows (ADR 0096).
    expect(moved).toMatchObject({ plannedOn: addDays(today, 3), targetOn: today });
    const after = JSON.parse((await get(id)).body) as { assignments: Array<{ personId: string }> };
    expect(after.assignments.map((a) => a.personId)).toEqual([planned]);
    await ok(act(id, 'move', 'head', { plannedOn: today }));
    await ok(act(id, 'confirm', 'plant_head'));
    await ok(act(id, 'lock', 'head'));
    // Still no new job on its day (the due notice itself is covered in pm-lifecycle.test.ts).
    await advance();
    expect(await pmTickets(machineId)).toHaveLength(1);

    const moves = (await history(id)).filter((entry) => entry.action === 'move');
    // A move keeps the people on the date (ADR 0096): nobody was taken off.
    expect(moves.map((entry) => entry.unassignedPersonIds)).toEqual([[], []]);
  });
});

describe('two moves to one day at the same moment', () => {
  it('answer the second with the day-taken refusal, not a fault', async () => {
    const machineId = await machine();
    const first = await created(machineId, addDays(today, 20));
    const second = await created(machineId, addDays(today, 21));
    const target = addDays(today, 25);
    let pending: Promise<Res> | null = null;
    await withTenant(f.db.app, A, async (client) => {
      const row = (await occurrenceById(client, A, first, 'update'))!;
      await saveOccurrence(client, A, first, { ...row, plannedOn: target });
      // The first move is written and not yet committed: the second cannot see it and waits on the table's key.
      pending = act(second, 'move', 'head', { plannedOn: target });
      await new Promise((resolve) => setTimeout(resolve, 400));
    });
    const res = await pending!;
    expect(res.statusCode, res.body).toBe(409);
    expect(res.json().error).toMatchObject({ code: 'conflict', field: 'plannedOn' });
    expect(await ok(get(second))).toMatchObject({ plannedOn: addDays(today, 21) });
  });
});

describe('a person id in capitals', () => {
  it('is the same person: accepted once, refused twice', async () => {
    const [id] = await confirmed(addDays(today, 30));
    const upper = people.technician!.toUpperCase();
    const res = await assign(id, [{ personId: upper, role: 'primary' }]);
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json().assignments).toEqual([
      { personId: people.technician, name: expect.any(String), role: 'primary' },
    ]);
    const twice = await assign(id, [
      { personId: upper, role: 'primary' },
      { personId: people.technician!, role: 'support' },
    ]);
    expect(twice.statusCode, twice.body).toBe(422);
  });
});

describe('a date whose job ended without telling it', () => {
  /** The job's end as the database holds it when the ticket listener failed: the ticket changed, the date did not. */
  const endJob = (ticketId: string, status: 'closed' | 'cancelled') =>
    f.admin.query(
      `UPDATE ticket SET status = $2, closed_at = CASE WHEN $2 = 'closed' THEN now() END WHERE id = $1`,
      [ticketId, status],
    );

  it('shows a cancelled job as no job, and can be unlocked', async () => {
    const [id] = await confirmed();
    const started = await ok(act(id, 'start', 'head'));
    await endJob((started.ticket as { id: string }).id, 'cancelled');
    expect(await ok(get(id))).toMatchObject({ state: 'locked', stage: 'locked' });

    expect(await ok(act(id, 'unlock', 'head'))).toMatchObject({
      state: 'confirmed',
      stage: 'confirmed',
      ticket: null,
    });
    const actions = (await history(id)).map((entry) => entry.action);
    expect(actions.slice(-2)).toEqual(['release', 'unlock']);
    // The release is the system's entry, not the person's who unlocked.
    expect((await history(id)).at(-2)).toMatchObject({ loginId: null, personId: null });
  });

  it('shows a closed job as done, and a move on it finds it done', async () => {
    const [id] = await confirmed();
    const started = await ok(act(id, 'start', 'head'));
    await endJob((started.ticket as { id: string }).id, 'closed');
    expect(await ok(get(id))).toMatchObject({ state: 'locked', stage: 'done' });

    expect((await act(id, 'cancel', 'head')).statusCode).toBe(409);
    expect(await ok(get(id))).toMatchObject({ state: 'done', stage: 'done', doneOn: today });
  });
});

describe('a locked date moved onto a day its person is already busy', () => {
  it('keeps the person and marks them not free that day, instead of taking them off (ADR 0096)', async () => {
    const [id] = await confirmed(addDays(today, 5));
    const [other] = await confirmed(addDays(today, 8));
    const busy = await person('Person 21');
    await ok(act(other, 'lock', 'head'));
    expect((await assign(other, [{ personId: busy, role: 'primary' }])).statusCode).toBe(200);
    await ok(act(id, 'lock', 'head'));
    expect((await assign(id, [{ personId: busy, role: 'primary' }])).statusCode).toBe(200);
    expect((await ok(get(id))).assignments).toEqual([
      { personId: busy, name: 'Person 21', role: 'primary' },
    ]);

    const moved = await ok(act(id, 'move', 'head', { plannedOn: addDays(today, 8) }));
    expect(moved).toMatchObject({ state: 'proposed', targetOn: addDays(today, 5) });
    expect((await ok(get(id))).assignments).toEqual([
      { personId: busy, name: 'Person 21', role: 'primary', notFree: true },
    ]);
    // The date it was due stays put through a second move.
    await ok(act(id, 'move', 'head', { plannedOn: addDays(today, 9) }));
    expect(await ok(get(id))).toMatchObject({
      targetOn: addDays(today, 5),
      assignments: [{ personId: busy, name: 'Person 21', role: 'primary' }],
    });
  });
});
