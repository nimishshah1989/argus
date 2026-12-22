import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startPeopleApp, type PeopleApp, TEMP } from './people-harness.js';

/**
 * ADR 0298 (bug sweep, 22 Dec): a ticket is handed only to the maintenance team or a vendor, never to an operator,
 * a production head or the board's screen person. Transfer, a pause's hand-over and an assign all answer 422.
 */
let t: PeopleApp;
let admin: string;
let n = 0;

async function person(team: string): Promise<string> {
  n += 1;
  const res = await t.call('POST', '/api/v1/people', admin, { name: `Hand Person ${n}`, team });
  expect(res.statusCode, res.body).toBe(201);
  return res.json().id;
}

async function user(team: string, role = 'technician') {
  const personId = await person(team);
  const username = `hand.user${n}`;
  const res = await t.call('POST', '/api/v1/logins', admin, {
    username,
    role,
    shared: false,
    personId,
    temporaryPassword: TEMP,
  });
  expect(res.statusCode, res.body).toBe(201);
  return { personId, token: await t.signIn(username, undefined, TEMP) };
}

async function working(token: string, personId: string): Promise<string> {
  const res = await t.call('POST', '/api/v1/tickets', token, {
    kind: 'general',
    location: 'Shop floor',
    workType: 'repair',
    problem: 'Door hinge',
    startNow: true,
    startByPersonId: personId,
  });
  expect(res.statusCode, res.body).toBe(201);
  return res.json().ticket.id;
}

beforeAll(async () => {
  t = await startPeopleApp();
  admin = await t.signIn('admin');
}, 120_000);

afterAll(() => t.stop());

describe('a ticket goes only to the repair teams (ADR 0298)', () => {
  it('refuses a hand-over to a production person (operator, head, the board) and takes maintenance or a vendor', async () => {
    const me = await user('maintenance');
    const id = await working(me.token, me.personId);
    const board = await person('production');
    const call = (action: string, body: object) =>
      t.call('POST', `/api/v1/tickets/${id}/${action}`, me.token, {
        personId: me.personId,
        ...body,
      });

    const transfer = await call('transfer', { toPersonId: board, note: 'For the screen' });
    expect(transfer.statusCode, transfer.body).toBe(422);
    expect(transfer.json().error).toMatchObject({
      field: 'toPersonId',
      message: 'Only the maintenance team or a vendor can take a ticket',
    });
    const pause = await call('pause', { reasonCode: 'spare', assignToPersonId: board });
    expect(pause.statusCode, pause.body).toBe(422);
    expect(pause.json().error.field).toBe('assignToPersonId');

    const vendor = await person('vendor');
    const ok = await call('transfer', { toPersonId: vendor, note: 'Vendor takes it' });
    expect(ok.statusCode, ok.body).toBe(200);
  });

  it('refuses a maintenance-team person who signs in only as the board or an operator', async () => {
    const me = await user('maintenance');
    const id = await working(me.token, me.personId);
    const screen = await user('maintenance', 'board');
    const floor = await user('maintenance', 'operator');
    for (const target of [screen.personId, floor.personId]) {
      const res = await t.call('POST', `/api/v1/tickets/${id}/transfer`, me.token, {
        personId: me.personId,
        toPersonId: target,
        note: 'Not a repairer',
      });
      expect(res.statusCode, res.body).toBe(422);
      expect(res.json().error.field).toBe('toPersonId');
    }
  });

  it('refuses a supervisor’s assign to a production person', async () => {
    const tech = await user('maintenance');
    const id = await working(tech.token, tech.personId);
    const boss = await user('maintenance', 'supervisor');
    const operator = await person('production');
    const res = await t.call('POST', `/api/v1/tickets/${id}/assign`, boss.token, {
      personId: boss.personId,
      toPersonId: operator,
    });
    expect(res.statusCode, res.body).toBe(422);
    expect(res.json().error.field).toBe('toPersonId');
  });
});
