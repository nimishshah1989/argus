// ADR 0095: the lifecycle of a planned PM date, end to end. One date is driven through every state (proposed far
// ahead, notified by the daily run, a refusal with another date, moved by maintenance, confirmed, locked, people put
// on it, its people told on the day, its job opened by a start, done by the job's close), then the side cases: missed, cancel, a supervisor of
// another cell, the roster, the old generator, another plant, the setting and the planner's port.
import { withTenant } from '@uptimo/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addDays } from '@uptimo/shared';
import {
  machinesWithOpenOccurrence,
  pmBlocks,
  pmThreadFacts,
  runPmAdvance,
  setRosterAvailability,
} from '../src/modules/pm/index.js';
import { runPmGenerate } from '../src/modules/tickets/index.js';
import {
  A,
  B,
  M_FREE,
  PASSWORD,
  SEG_A,
  startFixture,
  type Fixture,
  type Res,
} from './plant-settings-fixture.js';

const BASE = '/api/v1/pm/occurrences';
const ZONE = 'Asia/Kolkata';
const DAY = 86_400_000;

let f: Fixture;
let keyCounter = 0;
/** The plant's day while the test runs, and the same instant `n` days on (for the daily run's clock). */
let today = '';
const clockAt = (day: string): Date =>
  new Date(Date.now() + ((Date.parse(day) - Date.parse(today)) / DAY) * DAY);
/** The first working day (Monday to Saturday) on or after `day`. */
const workingDay = (day: string): string =>
  new Date(`${day}T00:00:00Z`).getUTCDay() === 0 ? addDays(day, 1) : day;

const people: Record<string, string> = {};
let otherCellSupervisor = '';
let otherCellToken = '';
let planId = '';

const errorOf = (res: Res) => res.json().error as { code: string; message: string; field?: string };
const act = (id: string, command: string, role: string, payload: object = {}) =>
  f.call('POST', `${BASE}/${id}/${command}`, f.tokens[role]!, payload);
const get = (id: string, role = 'head') => f.call('GET', `${BASE}/${id}`, f.tokens[role]!);
const create = (machineId: string, plannedOn: string, role = 'head') =>
  f.call('POST', BASE, f.tokens[role]!, { machineId, plannedOn });
const assign = (id: string, list: Array<{ personId: string; role: string }>) =>
  f.call('PUT', `${BASE}/${id}/assignments`, f.tokens.head!, { assignments: list });

async function created(machineId: string, plannedOn: string): Promise<string> {
  const res = await create(machineId, plannedOn);
  expect(res.statusCode, res.body).toBe(200);
  return res.json().id as string;
}

async function ok(res: Promise<Res>): Promise<Record<string, unknown>> {
  const done = await res;
  expect(done.statusCode, done.body).toBe(200);
  return done.json() as Record<string, unknown>;
}

const advance = (now: Date, tenantId = A) =>
  runPmAdvance(f.db.app, { now, boss: null, tenantId, allowFakeClock: true });
const generate = () =>
  runPmGenerate(f.db.app, {
    now: new Date(),
    tenantId: A,
    scheduledElsewhere: machinesWithOpenOccurrence,
  });

async function machine(code: string, cell = 'Cell 1'): Promise<string> {
  const row = await f.admin.query(
    'INSERT INTO machine (tenant_id, code, segment_id, cell) VALUES ($1, $2, $3, $4) RETURNING id',
    [A, code, SEG_A, cell],
  );
  return row.rows[0].id as string;
}

/** A machine plan last done long ago: the old generator would raise it today. */
async function plan(machineId: string, intervalDays = 182, tenantId = A): Promise<string> {
  const row = await f.admin.query(
    `INSERT INTO pm_plan (tenant_id, machine_id, title, interval_days, last_done_on)
     VALUES ($1, $2, 'Preventive maintenance', $3, '2026-01-01') RETURNING id`,
    [tenantId, machineId, intervalDays],
  );
  return row.rows[0].id as string;
}

/** Who was told what: the people of every message of one kind, sorted. */
async function told(kind: string, tenantId = A): Promise<string[]> {
  const rows = await f.admin.query(
    'SELECT person_id FROM notification WHERE tenant_id = $1 AND kind = $2 ORDER BY person_id',
    [tenantId, kind],
  );
  return rows.rows.map((row) => row.person_id as string);
}

const pmTickets = async (machineId: string) =>
  (
    await f.admin.query(
      `SELECT id, status, task_expected_on::text AS scheduled_on FROM ticket
        WHERE tenant_id = $1 AND machine_id = $2 AND raised_channel = 'pm' ORDER BY reported_at`,
      [A, machineId],
    )
  ).rows as Array<{ id: string; status: string; scheduled_on: string | null }>;

const auditRows = async (id: string) =>
  (
    await f.admin.query(
      `SELECT action, login_id, before, after FROM audit_log
        WHERE entity = 'pm_occurrence' AND entity_id = $1 ORDER BY at, created_at, id`,
      [id],
    )
  ).rows as Array<{
    action: string;
    login_id: string | null;
    before: Record<string, unknown> | null;
    after: Record<string, unknown>;
  }>;

function ticketPost(url: string, token: string, payload: object): Promise<Res> {
  keyCounter += 1;
  return f.app.inject({
    method: 'POST',
    url,
    headers: {
      host: 'plant-a.localhost',
      'content-type': 'application/json',
      authorization: `Bearer ${token}`,
      'idempotency-key': `pml-${keyCounter}`,
    },
    payload,
  });
}

const pmReport = (plan: string) => ({
  kind: 'report',
  at: new Date().toISOString(),
  report: {
    pmReport: { planId: plan, total: 0, undone: [], readings: {}, comments: null, doneBy: null },
  },
});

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
  // A supervisor whose login is of another cell: it may not answer for a machine of Cell 1, and is not told.
  otherCellSupervisor = (
    await f.admin.query(
      "INSERT INTO person (tenant_id, name, team) VALUES ($1, 'Person 9', 'production') RETURNING id",
      [A],
    )
  ).rows[0].id as string;
  await f.admin.query(
    `INSERT INTO login (tenant_id, person_id, username, password_hash, role, shared, cell)
     SELECT tenant_id, $2, 'plant-a-supervisor-cell-9', password_hash, 'supervisor', false, 'Cell 9'
       FROM login WHERE tenant_id = $1 AND username = 'plant-a-supervisor'`,
    [A, otherCellSupervisor],
  );
  const signedIn = await f.app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    headers: { host: 'plant-a.localhost', 'content-type': 'application/json' },
    payload: { username: 'plant-a-supervisor-cell-9', password: PASSWORD },
  });
  expect(signedIn.statusCode, signedIn.body).toBe(200);
  otherCellToken = signedIn.json().token as string;
  planId = await plan(M_FREE);
}, 180_000);

afterAll(async () => f.stop());

describe('one planned PM date, from proposed to done', () => {
  let id = '';
  let second = '';
  let secondMachine = '';
  let far = '';
  let ticketId = '';

  it('is created by maintenance as proposed, far ahead, on the machine’s effective plan', async () => {
    far = addDays(today, 40);
    const res = await create(M_FREE, far);
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toMatchObject({
      machineId: M_FREE,
      machineCode: 'VC-01',
      cell: 'Cell 1',
      planId,
      planTitle: 'Preventive maintenance',
      plannedOn: far,
      toleranceDays: 15,
      source: 'manual',
      state: 'proposed',
      stage: 'proposed',
      assignments: [],
      ticket: null,
    });
    id = res.json().id as string;

    // The same plan, machine and day again is a conflict; production cannot add a date; the past is refused.
    expect((await create(M_FREE, far)).statusCode).toBe(409);
    expect((await create(M_FREE, addDays(far, 1), 'supervisor')).statusCode).toBe(403);
    const past = await create(M_FREE, addDays(today, -1));
    expect(past.statusCode).toBe(422);
    expect(errorOf(past).field).toBe('plannedOn');
  });

  it('is left alone by the old generator, though its plan is long overdue', async () => {
    expect(await generate()).toMatchObject({ raised: 0 });
    expect(await pmTickets(M_FREE)).toHaveLength(0);
  });

  it('is not sent to production before the notice day', async () => {
    expect(await advance(clockAt(addDays(far, -16)))).toMatchObject({ notified: 0 });
    expect((await get(id)).json().state).toBe('proposed');
    expect(await told('pm.notice')).toEqual([]);
  });

  it('is notified exactly once when the daily run runs twice on the notice day', async () => {
    const noticeDay = clockAt(addDays(far, -15));
    expect(await advance(noticeDay)).toMatchObject({ tenants: 1, notified: 1, due: 0 });
    expect(await advance(noticeDay)).toMatchObject({ notified: 0 });
    const row = (await get(id)).json();
    expect(row).toMatchObject({ state: 'notified', stage: 'notified' });
    expect(row.notifiedAt).not.toBeNull();
    // Production is the supervisor (a login with no cell covers every cell) and the plant head, once each.
    expect(await told('pm.notice')).toEqual([people.supervisor, people.plant_head].sort());
    expect(await told('pm.notice')).not.toContain(otherCellSupervisor);
  });

  it('is refused by production with another date: confirmed on that date, and maintenance is told', async () => {
    const sunday = addDays(today, ((7 - new Date(`${today}T00:00:00Z`).getUTCDay()) % 7) + 7);
    const onSunday = await act(id, 'propose-date', 'supervisor', { plannedOn: sunday });
    expect(onSunday.statusCode, onSunday.body).toBe(422);
    expect(errorOf(onSunday)).toMatchObject({ code: 'validation', field: 'plannedOn' });
    expect((await act(id, 'propose-date', 'supervisor', { plannedOn: today })).statusCode).toBe(
      422,
    );
    expect((await act(id, 'propose-date', 'head', { plannedOn: addDays(far, 9) })).statusCode).toBe(
      403,
    );

    const proposed = workingDay(addDays(today, 50));
    const row = await ok(
      act(id, 'propose-date', 'supervisor', { plannedOn: proposed, reason: 'Order to ship' }),
    );
    expect(row).toMatchObject({
      state: 'confirmed',
      plannedOn: proposed,
      confirmedByPersonId: people.supervisor,
    });
    expect(row.confirmedAt).not.toBeNull();
    expect(await told('pm.date_proposed')).toEqual([people.head]);
  });

  it('is moved by maintenance: proposed again, and the notice fires exactly once for the new date', async () => {
    expect((await act(id, 'move', 'supervisor', { plannedOn: today })).statusCode).toBe(403);
    expect((await act(id, 'move', 'head', { plannedOn: addDays(today, -1) })).statusCode).toBe(422);
    const row = await ok(act(id, 'move', 'head', { plannedOn: today, reason: 'Spares arrived' }));
    expect(row).toMatchObject({
      state: 'proposed',
      plannedOn: today,
      notifiedAt: null,
      confirmedAt: null,
      confirmedByPersonId: null,
    });
    // Production had agreed to the old date, so it is told of the move at once.
    expect(await told('pm.moved')).toEqual([people.supervisor, people.plant_head].sort());

    // The new date is already inside the notice window: the next run sends the notice, a second run does not.
    expect(await advance(new Date())).toMatchObject({ notified: 1, due: 0, unconfirmed: 1 });
    expect(await advance(new Date())).toMatchObject({ notified: 0, due: 0, unconfirmed: 0 });
    expect((await get(id)).json().state).toBe('notified');
    expect(await told('pm.notice')).toEqual(
      [people.supervisor, people.supervisor, people.plant_head, people.plant_head].sort(),
    );
    // The day has come unconfirmed: no job is raised, and the maintenance head is told once.
    expect(await pmTickets(M_FREE)).toHaveLength(0);
    expect(await told('pm.unconfirmed')).toEqual([people.head]);
  });

  it('cannot be locked or given people before production confirms', async () => {
    expect((await act(id, 'lock', 'head')).statusCode).toBe(409);
    expect((await assign(id, [{ personId: people.technician!, role: 'primary' }])).statusCode).toBe(
      409,
    );
    expect((await act(id, 'start', 'technician')).statusCode).toBe(409);
  });

  it('is refused to a supervisor of another cell, and confirmed by production', async () => {
    const foreign = await f.call('POST', `${BASE}/${id}/confirm`, otherCellToken, {});
    expect(foreign.statusCode, foreign.body).toBe(403);
    expect((await act(id, 'confirm', 'technician')).statusCode).toBe(403);
    // The maintenance head may confirm (Bhaven PM12, pm-lifecycle-checklist); another date is production's to propose.
    expect(
      (await act(id, 'propose-date', 'head', { plannedOn: addDays(today, 30) })).statusCode,
    ).toBe(403);
    expect((await get(id)).json().state).toBe('notified');

    const row = await ok(act(id, 'confirm', 'plant_head'));
    expect(row).toMatchObject({
      state: 'confirmed',
      stage: 'confirmed',
      confirmedByPersonId: people.plant_head,
    });
    expect(await told('pm.confirmed')).toEqual([people.head]);
    expect((await act(id, 'confirm', 'plant_head')).statusCode).toBe(409);
  });

  it('is locked by maintenance, unlocked and locked again', async () => {
    expect((await act(id, 'lock', 'technician')).statusCode).toBe(403);
    expect(await ok(act(id, 'lock', 'head'))).toMatchObject({ state: 'locked', stage: 'locked' });
    // ADR 0096: a locked date with no job may move, so a move reaches the day check (a past day is 422, not 409).
    expect((await act(id, 'move', 'head', { plannedOn: addDays(today, -1) })).statusCode).toBe(422);
    expect(await ok(act(id, 'unlock', 'head'))).toMatchObject({
      state: 'confirmed',
      lockedAt: null,
    });
    const locked = await ok(act(id, 'lock', 'admin'));
    expect(locked.lockedAt).not.toBeNull();
  });

  it('gets its people: stage assigned, and the same person on a second PM that day is refused', async () => {
    const row = await ok(
      assign(id, [
        { personId: people.technician!, role: 'primary' },
        { personId: people.operator!, role: 'support' },
      ]),
    );
    expect(row).toMatchObject({ state: 'locked', stage: 'assigned' });
    expect(row.assignments).toEqual([
      { personId: people.technician, name: 'plant-a technician', role: 'primary' },
      { personId: people.operator, name: 'plant-a operator', role: 'support' },
    ]);
    // Locked with people: each of them is told once, however often the list is saved.
    await ok(
      assign(id, [
        { personId: people.technician!, role: 'primary' },
        { personId: people.operator!, role: 'support' },
      ]),
    );
    expect(await told('pm.assigned')).toEqual([people.technician, people.operator].sort());

    secondMachine = await machine('VC-21');
    await plan(secondMachine);
    second = await created(secondMachine, today);
    await ok(act(second, 'confirm', 'supervisor'));
    const clash = await assign(second, [{ personId: people.technician!, role: 'support' }]);
    expect(clash.statusCode, clash.body).toBe(409);
    expect(errorOf(clash)).toMatchObject({ code: 'conflict', field: 'assignments' });
    expect((await get(second)).json().assignments).toEqual([]);
    // Somebody else is free; an unknown person and a person named twice are not accepted.
    await ok(assign(second, [{ personId: people.head!, role: 'primary' }]));
    expect((await assign(second, [{ personId: B, role: 'primary' }])).statusCode).toBe(422);
    expect(
      (
        await assign(second, [
          { personId: people.head!, role: 'primary' },
          { personId: people.head!, role: 'support' },
        ])
      ).statusCode,
    ).toBe(422);
  });

  it('refuses a person the roster says is away, and is the planner’s list of blocked people', async () => {
    setRosterAvailability(async (_tx, _tenantId, q) =>
      (q.personIds ?? []).map((personId) => ({
        personId,
        day: q.from,
        available: personId !== people.admin,
        shiftCode: null,
        reason: personId === people.admin ? ('leave' as const) : null,
      })),
    );
    try {
      const away = await assign(second, [{ personId: people.admin!, role: 'primary' }]);
      expect(away.statusCode, away.body).toBe(409);
      expect(errorOf(away).field).toBe('assignments');
      await ok(assign(second, [{ personId: people.head!, role: 'primary' }]));
    } finally {
      setRosterAvailability();
    }
    const blocks = await withTenant(f.db.app, A, (client) =>
      pmBlocks(client, A, { from: today, to: today }),
    );
    expect(blocks).toHaveLength(3);
    expect(blocks).toEqual(
      expect.arrayContaining([
        {
          personId: people.technician,
          day: today,
          occurrenceId: id,
          machineId: M_FREE,
          role: 'primary',
        },
        {
          personId: people.operator,
          day: today,
          occurrenceId: id,
          machineId: M_FREE,
          role: 'support',
        },
        {
          personId: people.head,
          day: today,
          occurrenceId: second,
          machineId: secondMachine,
          role: 'primary',
        },
      ]),
    );
    expect(
      await withTenant(f.db.app, B, (client) => pmBlocks(client, B, { from: today, to: today })),
    ).toEqual([]);
  });

  it('is due on its day: the daily run tells its people and raises no job; a person’s start opens one, unnumbered', async () => {
    // ADR 0276: no ticket before a person starts the PM, and no PM number before its report is filed.
    expect(await advance(new Date())).toMatchObject({ due: 1, notified: 0, missed: 0 });
    expect(await pmTickets(M_FREE)).toHaveLength(0);
    expect(await advance(new Date())).toMatchObject({ due: 0 });
    await ok(act(id, 'start', 'technician'));
    const tickets = await pmTickets(M_FREE);
    expect(tickets).toHaveLength(1);
    expect(tickets[0]).toMatchObject({ status: 'open', scheduled_on: today });
    ticketId = tickets[0]!.id;
    const row = (await get(id)).json();
    expect(row).toMatchObject({ state: 'locked', stage: 'in_progress' });
    expect(row.ticket).toMatchObject({ id: ticketId, status: 'open' });
    expect(row.ticket.ref).toMatch(/^PMD-/);
    // The job names the people put on its date, though none of them has worked on it yet.
    const job = (await f.call('GET', `/api/v1/tickets/${ticketId}`, f.tokens.head!)).json();
    expect(job.pmPlannedPeople).toEqual(
      row.assignments.map((a: { personId: string }) => a.personId),
    );
    expect(job.pmPlannedPeople.length).toBeGreaterThan(0);

    expect(await advance(new Date())).toMatchObject({ due: 0 });
    expect(await generate()).toMatchObject({ raised: 0 });
    expect(await pmTickets(M_FREE)).toHaveLength(1);
    // The confirmed but unlocked second date gets no job from the run.
    expect(await pmTickets(secondMachine)).toHaveLength(0);

    // While its job is open the date cannot be unlocked, cancelled, started again or given other people.
    for (const command of ['unlock', 'cancel', 'start'])
      expect((await act(id, command, 'head')).statusCode, command).toBe(409);
    expect((await assign(id, [])).statusCode).toBe(409);
  });

  it('is done when the technician closes the job with a PM report', async () => {
    const started = await ticketPost(`/api/v1/tickets/${ticketId}/start`, f.tokens.technician!, {});
    expect(started.statusCode, started.body).toBe(200);
    const closed = await ticketPost(
      `/api/v1/tickets/${ticketId}/close`,
      f.tokens.technician!,
      pmReport(planId),
    );
    expect(closed.statusCode, closed.body).toBe(200);

    const closedDay = (
      await f.admin.query(
        `SELECT ((closed_at AT TIME ZONE '${ZONE}')::date)::text AS day FROM ticket WHERE id = $1`,
        [ticketId],
      )
    ).rows[0].day as string;
    const row = (await get(id)).json();
    expect(row).toMatchObject({ state: 'done', stage: 'done', doneOn: closedDay });
    expect(row.ticket).toMatchObject({ id: ticketId, status: 'closed' });
    // The close itself moved the plan, once.
    const planRow = await f.admin.query(
      'SELECT last_done_on::text AS day FROM pm_plan WHERE id = $1',
      [planId],
    );
    expect(planRow.rows[0].day).toBe(closedDay);
    // Done is final.
    for (const command of ['confirm', 'lock', 'unlock', 'cancel', 'start'])
      expect((await act(id, command, 'admin')).statusCode, command).toBe(409);
    expect(await advance(new Date())).toMatchObject({ due: 0, settled: 0, missed: 0 });
  });

  it('has one audit entry for every move, with states, dates, actor and reason', async () => {
    const rows = await auditRows(id);
    expect(rows.map((row) => row.action.replace('pm_occurrence.', ''))).toEqual([
      'create',
      'notify',
      'propose_date',
      'move',
      'notify',
      'confirm',
      'lock',
      'unlock',
      'lock',
      'assign',
      'assign',
      'start',
      'done',
    ]);
    const proposed = rows[2]!;
    expect(proposed.before).toMatchObject({ state: 'notified', plannedOn: far });
    expect(proposed.after).toMatchObject({
      state: 'confirmed',
      plannedOn: workingDay(addDays(today, 50)),
      by: people.supervisor,
      reason: 'Order to ship',
    });
    expect(proposed.login_id).not.toBeNull();
    // The daily run has no login; a person's move names one.
    expect(rows[1]!.login_id).toBeNull();
    // The start is a person's (ADR 0276), so it names their login.
    expect(rows[11]!.login_id).not.toBeNull();
    expect(rows[11]!).toMatchObject({ after: { state: 'locked', ticketId } });
    expect(rows[12]!.after).toMatchObject({ state: 'done', by: people.technician });

    const history = (await get(id)).json().history as Array<Record<string, unknown>>;
    expect(history).toHaveLength(rows.length);
    expect(history[3]).toMatchObject({
      action: 'move',
      personId: people.head,
      fromState: 'confirmed',
      toState: 'proposed',
      toDate: today,
      reason: 'Spares arrived',
    });
  });

  it('lists with filters', async () => {
    const all = (await f.call('GET', BASE, f.tokens.supervisor!)).json();
    expect(all.today).toBe(today);
    expect(all.noticeDays).toBe(15);
    expect(all.items.map((item: { id: string }) => item.id).sort()).toEqual([id, second].sort());
    const filtered = async (query: string) =>
      (await f.call('GET', `${BASE}?${query}`, f.tokens.technician!))
        .json()
        .items.map((item: { id: string }) => item.id);
    expect(await filtered('state=done')).toEqual([id]);
    expect(await filtered(`machineId=${secondMachine}`)).toEqual([second]);
    expect(await filtered(`from=${addDays(today, 1)}`)).toEqual([]);
    expect(await filtered(`from=${today}&to=${today}&state=confirmed`)).toEqual([second]);
    expect((await f.call('GET', `${BASE}?state=refused`, f.tokens.head!)).statusCode).toBe(422);
    expect((await f.call('GET', BASE, f.tokens.operator!)).statusCode).toBe(403);
  });
});

describe('a job that is cancelled', () => {
  it('gives the date back, locked, and the daily run does not raise it again', async () => {
    const machineId = await machine('VC-22');
    await plan(machineId);
    const id = await created(machineId, today);
    await ok(act(id, 'confirm', 'supervisor'));
    // A technician starts a confirmed date by hand: it is locked by the start.
    const started = await ok(act(id, 'start', 'technician'));
    expect(started).toMatchObject({ state: 'locked', stage: 'in_progress' });
    const ticket = started.ticket as { id: string };
    const cancelled = await ticketPost(`/api/v1/tickets/${ticket.id}/cancel`, f.tokens.head!, {
      reason: 'Raised by mistake',
    });
    expect(cancelled.statusCode, cancelled.body).toBe(200);
    expect((await get(id)).json()).toMatchObject({
      state: 'locked',
      stage: 'locked',
      ticket: null,
    });

    expect(await advance(new Date())).toMatchObject({ due: 0 });
    expect(await pmTickets(machineId)).toHaveLength(1);
    // A person may start it again, or cancel the date.
    expect(await ok(act(id, 'cancel', 'head'))).toMatchObject({ state: 'cancelled' });
  });
});

describe('missed', () => {
  it('marks an open date with no job missed once its tolerance has passed, and not a day earlier', async () => {
    const machineId = await machine('VC-23');
    await plan(machineId, 30); // a 30-day plan is judged at ±2 days
    const id = await created(machineId, today);
    expect((await get(id)).json().toleranceDays).toBe(2);
    await ok(act(id, 'confirm', 'supervisor'));
    await ok(act(id, 'lock', 'head'));
    // Locked, but its machine is scrapped before the day: the run cannot raise a job and leaves the date.
    await f.admin.query("UPDATE machine SET status = 'scrapped' WHERE id = $1", [machineId]);

    expect(await advance(clockAt(addDays(today, 2)))).toMatchObject({ missed: 0, due: 0 });
    expect((await get(id)).json().state).toBe('locked');
    const run = await advance(clockAt(addDays(today, 3)));
    expect(run.missed).toBeGreaterThanOrEqual(1);
    expect((await get(id)).json()).toMatchObject({
      state: 'missed',
      stage: 'missed',
      doneOn: null,
    });
    expect((await auditRows(id)).at(-1)).toMatchObject({
      action: 'pm_occurrence.miss',
      login_id: null,
      before: { state: 'locked' },
      after: { state: 'missed' },
    });
    expect((await act(id, 'confirm', 'supervisor')).statusCode).toBe(409);
  });
});

describe('cancel', () => {
  it('is for the maintenance head and the admin, keeps the row, and is final', async () => {
    const machineId = await machine('VC-24');
    await plan(machineId);
    const id = await created(machineId, addDays(today, 60));
    for (const role of ['technician', 'supervisor', 'plant_head'])
      expect((await act(id, 'cancel', role)).statusCode, role).toBe(403);
    const row = await ok(act(id, 'cancel', 'head', { reason: 'Machine sold' }));
    expect(row).toMatchObject({ state: 'cancelled', stage: 'cancelled' });
    expect((await auditRows(id)).at(-1)).toMatchObject({
      action: 'pm_occurrence.cancel',
      before: { state: 'proposed' },
      after: { state: 'cancelled', by: people.head, reason: 'Machine sold' },
    });
    expect((await act(id, 'cancel', 'head')).statusCode).toBe(409);
    expect((await act(id, 'move', 'head', { plannedOn: addDays(today, 61) })).statusCode).toBe(409);
  });
});

describe('the old generator', () => {
  it('skips a machine with an open date and raises the others; a cancelled date frees the machine', async () => {
    const planned = await machine('VC-25');
    const unplanned = await machine('VC-26');
    await plan(planned);
    await plan(unplanned);
    const id = await created(planned, addDays(today, 90));

    // The run also raises the machines of the cases above whose dates are cancelled: their plans are due too.
    expect((await generate()).raised).toBeGreaterThanOrEqual(1);
    expect(await pmTickets(unplanned)).toHaveLength(1);
    expect(await pmTickets(planned)).toHaveLength(0);

    await ok(act(id, 'cancel', 'admin'));
    expect(await generate()).toMatchObject({ raised: 1 });
    expect(await pmTickets(planned)).toHaveLength(1);
    expect(await generate()).toMatchObject({ raised: 0 });
  });
});

describe('another plant', () => {
  it('cannot see, move or be told about this plant’s dates', async () => {
    const machineId = await machine('VC-27');
    await plan(machineId);
    const id = await created(machineId, addDays(today, 5));
    const other = f.tokens['b-admin']!;

    expect((await f.call('GET', BASE, other)).json().items).toEqual([]);
    expect((await f.call('GET', `${BASE}/${id}`, other)).statusCode).toBe(404);
    for (const command of ['confirm', 'lock', 'cancel', 'start'])
      expect(
        (await f.call('POST', `${BASE}/${id}/${command}`, other, {})).statusCode,
        command,
      ).toBe(404);
    const put = await f.call('PUT', `${BASE}/${id}/assignments`, other, { assignments: [] });
    expect(put.statusCode).toBe(404);
    // A machine of the other plant is unknown here.
    expect((await create(M_FREE, addDays(today, 5), 'b-admin')).statusCode).toBe(404);

    // The other plant's daily run touches nothing here, and under its own row security it sees no date.
    const before = (await get(id)).json();
    expect(await advance(new Date(), B)).toMatchObject({ tenants: 1, notified: 0, due: 0 });
    expect((await get(id)).json()).toEqual(before);
    expect(await told('pm.notice', B)).toEqual([]);
    const seen = await withTenant(f.db.app, B, (client) =>
      client.query('SELECT count(*)::int AS n FROM pm_occurrence'),
    );
    expect(seen.rows[0].n).toBe(0);
  });
});

describe('the notice window is a plant setting', () => {
  const put = (value: unknown, role: string) =>
    f.call('PUT', '/api/v1/settings/pm_notice_days', f.tokens[role]!, { value });

  it('is 15 days until the head or the admin sets it, between 1 and 60', async () => {
    expect((await put(10, 'supervisor')).statusCode).toBe(403);
    for (const bad of [0, 61, 7.5, '10'])
      expect((await put(bad, 'head')).statusCode, String(bad)).toBe(422);
    expect((await put(10, 'head')).statusCode).toBe(200);
    expect((await f.call('GET', BASE, f.tokens.head!)).json().noticeDays).toBe(10);

    const machineId = await machine('VC-28');
    await plan(machineId);
    const id = await created(machineId, addDays(today, 30));
    await advance(clockAt(addDays(today, 19)));
    expect((await get(id)).json().state).toBe('proposed');
    await advance(clockAt(addDays(today, 20)));
    expect((await get(id)).json().state).toBe('notified');
  });
});

describe('what the conversation module reads', () => {
  it('is the machine, its cell and the people planned on the date; null for an unknown or foreign date', async () => {
    const machineId = await machine('VC-29');
    await plan(machineId);
    const id = await created(machineId, workingDay(addDays(today, 40)));
    const facts = await withTenant(f.db.app, A, (client) => pmThreadFacts(client, A, id));
    expect(facts).toMatchObject({ machineId, assignedPersonIds: [] });
    expect(facts).toHaveProperty('cell');
    expect(await withTenant(f.db.app, B, (client) => pmThreadFacts(client, B, id))).toBeNull();
    expect(
      await withTenant(f.db.app, A, (client) =>
        pmThreadFacts(client, A, '00000000-0000-4000-8000-000000000000'),
      ),
    ).toBeNull();
  });
});
