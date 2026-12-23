// ADR 0316 (Bhaven's review row PM11): production writes a request on a coming PM from the Floor, maintenance answers
// it on the job, production reads the answer, and both print on the PM report. Then who may do which, the cell a login
// is kept to, what a finished PM still takes, a retried send, another plant, and an erased person's name.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withTenant } from '@uptimo/db';
import {
  addDays,
  pmRequestItemSchema,
  pmUpcomingReplySchema,
  type PmRequestItem,
  type PmUpcomingReply,
} from '@uptimo/shared';
import { erasePerson } from '../src/modules/identity/index.js';
import { requestsOfTicket } from '../src/modules/pm/index.js';
import {
  A,
  M_FREE,
  PASSWORD,
  SEG_A,
  startFixture,
  type Fixture,
  type Res,
} from './plant-settings-fixture.js';

const P = '/api/v1/pm';
const ZONE = 'Asia/Kolkata';
const NOBODY = '30000000-0000-4000-8000-000000000001';

let f: Fixture;
let today = '';
let planId = '';
let cellToken = '';
const dates: Record<string, string> = {};

const upcoming = async (role = 'operator'): Promise<PmUpcomingReply> => {
  const res = await f.call('GET', `${P}/upcoming`, f.tokens[role] ?? role);
  expect(res.statusCode, res.body).toBe(200);
  return pmUpcomingReplySchema.parse(res.json());
};
const ask = (id: string, text: string, role = 'operator') =>
  f.call('POST', `${P}/occurrences/${id}/requests`, f.tokens[role] ?? role, { text });
const answer = (id: string, requestId: string, words: string, role = 'technician') =>
  f.call('PUT', `${P}/occurrences/${id}/requests/${requestId}`, f.tokens[role]!, { answer: words });
const item = (res: Res): PmRequestItem => {
  expect(res.statusCode, res.body).toBe(200);
  return pmRequestItemSchema.parse(res.json());
};

/** One machine with one planned PM in a state; the CHECKs want the times that go with it. */
async function pm(
  code: string,
  day: string,
  over: { state?: string; cell?: string; doneOn?: string; updatedAt?: string } = {},
): Promise<void> {
  const state = over.state ?? 'confirmed';
  const machine = await f.admin.query(
    'INSERT INTO machine (tenant_id, code, segment_id, cell) VALUES ($1, $2, $3, $4) RETURNING id',
    [A, code, SEG_A, over.cell ?? 'Cell 1'],
  );
  const row = await f.admin.query(
    `INSERT INTO pm_occurrence (tenant_id, pm_plan_id, machine_id, planned_on, source, state, confirmed_at, locked_at,
                                done_on)
     VALUES ($1, $2, $3, $4, 'manual', $5, now(), now(), $6) RETURNING id`,
    [A, planId, machine.rows[0].id, day, state, over.doneOn ?? null],
  );
  dates[code] = row.rows[0].id as string;
}

/** Puts a PM job on a date, which locks it; `status` closed is what the report's filing leaves. */
async function job(code: string, ref: string, status = 'working'): Promise<string> {
  const row = await f.admin.query(
    `INSERT INTO ticket (tenant_id, ref, kind, status, machine_id, problem, reported_at, severity, raised_channel)
     SELECT $1, $2, 'general', $3, machine_id, 'Preventive maintenance', now(), 'S3', 'pm'
       FROM pm_occurrence WHERE id = $4 RETURNING id`,
    [A, ref, status, dates[code]],
  );
  await f.admin.query("UPDATE pm_occurrence SET state = 'locked', ticket_id = $2 WHERE id = $1", [
    dates[code],
    row.rows[0].id,
  ]);
  return row.rows[0].id as string;
}

async function signIn(username: string, extra: object = {}): Promise<string> {
  const res = await f.app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    headers: { host: 'plant-a.localhost', 'content-type': 'application/json' },
    payload: { username, password: PASSWORD, ...extra },
  });
  expect(res.statusCode, res.body).toBe(200);
  return res.json().token as string;
}

beforeAll(async () => {
  f = await startFixture();
  today = new Date().toLocaleDateString('en-CA', { timeZone: ZONE });
  const plan = await f.admin.query(
    `INSERT INTO pm_plan (tenant_id, machine_id, title, interval_days, last_done_on)
     VALUES ($1, $2, 'Six-monthly PM', 182, '2026-01-01') RETURNING id`,
    [A, M_FREE],
  );
  planId = plan.rows[0].id as string;
  await pm('RQ-SOON', addDays(today, 5));
  await pm('RQ-LATE', addDays(today, -2));
  await pm('RQ-FAR', addDays(today, 31));
  await pm('RQ-OTHER', addDays(today, 6), { cell: 'Cell 2' });
  await pm('RQ-DONE', addDays(today, -3), { state: 'done', doneOn: addDays(today, -3) });
  await pm('RQ-OFF', addDays(today, 4), { state: 'cancelled' });
  await f.admin.query(
    `INSERT INTO login (tenant_id, person_id, username, password_hash, role, shared, cell)
     SELECT tenant_id, person_id, 'plant-a-cell-2', password_hash, 'operator', false, 'Cell 2' FROM login
      WHERE tenant_id = $1 AND username = 'plant-a-operator'`,
    [A],
  );
  cellToken = await signIn('plant-a-cell-2');
}, 120_000);
afterAll(() => f?.stop());

describe('the coming PMs on the Floor', () => {
  it('lists open PMs of the next 30 days, late ones and lately finished ones by day; not later or cancelled ones', async () => {
    const reply = await upcoming();
    expect(reply).toMatchObject({ today, days: 30, cell: null });
    expect(reply.items.map((one) => one.machineCode)).toEqual([
      'RQ-DONE',
      'RQ-LATE',
      'RQ-SOON',
      'RQ-OTHER',
    ]);
    expect(reply.items[0]).toMatchObject({ stage: 'done', canAsk: false, handover: null });
    expect(reply.items[2]).toMatchObject({
      cell: 'Cell 1',
      planTitle: 'Six-monthly PM',
      plannedOn: addDays(today, 5),
      stage: 'confirmed',
      canAsk: true,
      requests: [],
    });
  });

  it('keeps a login with a cell to that cell, to read and to write', async () => {
    const reply = await upcoming(cellToken);
    expect(reply.cell).toBe('Cell 2');
    expect(reply.items.map((one) => one.machineCode)).toEqual(['RQ-OTHER']);
    expect((await ask(dates['RQ-SOON']!, 'Not my cell', cellToken)).statusCode).toBe(403);
  });
});

describe('a request, from the Floor to the report', () => {
  let ticketId = '';
  let requestId = '';

  it('production writes it; the same words sent again stay one request', async () => {
    const first = item(await ask(dates['RQ-SOON']!, '  Check the coolant leak  '));
    expect(first.requests).toHaveLength(1);
    expect(first.requests[0]).toMatchObject({
      text: 'Check the coolant leak',
      by: 'plant-a operator',
      answer: null,
      canAnswer: false,
    });
    requestId = first.requests[0]!.id;
    expect(
      item(await ask(dates['RQ-SOON']!, 'Check the coolant leak')).requests.map((r) => r.id),
    ).toEqual([requestId]);
  });

  it('maintenance reads it on the job and answers it; the answer can be corrected while the PM is open', async () => {
    ticketId = await job('RQ-SOON', 'PMD-1');
    const res = await f.call('GET', `${P}/requests?ticketId=${ticketId}`, f.tokens.technician!);
    expect(res.json().item).toMatchObject({ id: dates['RQ-SOON'], stage: 'in_progress' });
    expect(res.json().item.requests[0]).toMatchObject({ id: requestId, canAnswer: true });
    item(await answer(dates['RQ-SOON']!, requestId, 'Hose changd'));
    const fixed = item(await answer(dates['RQ-SOON']!, requestId, 'Hose changed'));
    expect(fixed.requests[0]!.answer).toMatchObject({
      text: 'Hose changed',
      by: 'plant-a technician',
    });
  });

  it('production reads the answer on the Floor after the PM is done, and the report has both', async () => {
    item(await ask(dates['RQ-SOON']!, 'Grease the door rail'));
    await f.admin.query("UPDATE ticket SET status = 'closed', closed_at = now() WHERE id = $1", [
      ticketId,
    ]);
    const done = (await upcoming()).items.find((one) => one.machineCode === 'RQ-SOON')!;
    expect(done).toMatchObject({ stage: 'done', canAsk: false });
    expect(done.requests.map((r) => r.answer?.text ?? null)).toEqual(['Hose changed', null]);
    const printed = await withTenant(f.db.app, A, (tx) => requestsOfTicket(tx, A, ticketId));
    expect(printed.map((r) => [r.text, r.by, r.answer?.text ?? null])).toEqual([
      ['Check the coolant leak', 'plant-a operator', 'Hose changed'],
      ['Grease the door rail', 'plant-a operator', null],
    ]);
  });

  it('a done PM takes no new request and keeps its answers; a missing answer can still be given once', async () => {
    const id = dates['RQ-SOON']!;
    expect((await ask(id, 'One more')).statusCode).toBe(409);
    expect((await answer(id, requestId, 'Other words')).statusCode).toBe(409);
    const late = (await upcoming('technician')).items.find((one) => one.id === id)!.requests[1]!;
    expect(late.canAnswer).toBe(true);
    expect(item(await answer(id, late.id, 'Greased')).requests[1]).toMatchObject({
      canAnswer: false,
      answer: { text: 'Greased' },
    });
    expect((await answer(id, late.id, 'Again')).statusCode).toBe(409);
  });
});

describe('who may do which', () => {
  it('production asks (operator, supervisor, plant head, admin); maintenance alone and the board do not', async () => {
    const id = dates['RQ-LATE']!;
    for (const role of ['operator', 'supervisor', 'plant_head', 'admin'])
      expect((await ask(id, `From ${role}`, role)).statusCode, role).toBe(200);
    for (const role of ['technician', 'head', 'board'])
      expect((await ask(id, `From ${role}`, role)).statusCode, role).toBe(403);
  });

  it('maintenance answers (technician, supervisor, head, admin); operator, plant head and board do not', async () => {
    const id = dates['RQ-LATE']!;
    const [request] = (await upcoming()).items.find((one) => one.id === id)!.requests;
    for (const role of ['technician', 'supervisor', 'head', 'admin'])
      expect((await answer(id, request!.id, `By ${role}`, role)).statusCode, role).toBe(200);
    for (const role of ['operator', 'plant_head', 'board'])
      expect((await answer(id, request!.id, `By ${role}`, role)).statusCode, role).toBe(403);
  });

  it('a shared phone must first choose who is using it', async () => {
    const nobody = await signIn('plant-a-shared-operator');
    const res = await ask(dates['RQ-LATE']!, 'Who am I', nobody);
    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe('choose_acting_person');
  });
});

describe('the edges', () => {
  it('refuses empty and overlong words, an unknown PM, an unknown request and a 21st request', async () => {
    const id = dates['RQ-OTHER']!;
    expect((await ask(id, '   ')).statusCode).toBe(422);
    expect((await ask(id, 'x'.repeat(501))).statusCode).toBe(422);
    expect((await ask(NOBODY, 'Hello')).statusCode).toBe(404);
    expect((await answer(id, NOBODY, 'Hello')).statusCode).toBe(404);
    for (let n = 1; n <= 20; n += 1)
      expect((await ask(id, `Request ${n}`)).statusCode, String(n)).toBe(200);
    expect((await ask(id, 'Request 21')).statusCode).toBe(409);
  });

  it('a job with no planned date answers with no PM; the query wants exactly one key', async () => {
    const one = (query: string) => f.call('GET', `${P}/requests?${query}`, f.tokens.head!);
    expect((await one(`ticketId=${NOBODY}`)).json()).toEqual({ item: null });
    expect((await one('')).statusCode).toBe(422);
    expect((await one(`ticketId=${NOBODY}&occurrenceId=${NOBODY}`)).statusCode).toBe(422);
  });

  it('another plant sees none of it', async () => {
    expect((await upcoming('b-admin')).items).toEqual([]);
    const url = `${P}/requests?occurrenceId=${dates['RQ-LATE']}`;
    expect((await f.call('GET', url, f.tokens['b-admin']!)).json()).toEqual({ item: null });
  });

  it("an erased person's name leaves the requests and the answers", async () => {
    process.env.ERASURE_HASH_KEY = ['erasure', 'test', 'plant'].join('-').padEnd(40, 'x');
    const person = await f.admin.query(
      "INSERT INTO person (tenant_id, name, team) VALUES ($1, 'Madeup Karigar', 'production') RETURNING id",
      [A],
    );
    const id = dates['RQ-LATE']!;
    const asked = item(await ask(id, 'Ask madeup karigar about the noise', 'admin'));
    const request = asked.requests.at(-1)!;
    item(await answer(id, request.id, 'Madeup Karigar showed it'));
    await withTenant(f.db.router, A, (tx) =>
      erasePerson(tx, {
        tenantId: A,
        personId: person.rows[0].id as string,
        requestRef: 'request-0316',
        operator: 'agent-test',
      }),
    );
    delete process.env.ERASURE_HASH_KEY;
    const after = (await upcoming()).items.find((one) => one.id === id)!.requests;
    expect(after).toHaveLength(asked.requests.length);
    expect(after.at(-1)).toMatchObject({
      text: 'Ask Former staff about the noise',
      answer: { text: 'Former staff showed it' },
    });
    expect(after[0]!.text).toBe('From operator');
  });
});
