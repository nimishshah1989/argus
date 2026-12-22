import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { A, startFixture, type Fixture } from './plant-settings-fixture.js';

/** Bhaven's note D10: a follow-up task's machine-stopped minutes come from its own clock, never typed. */
let f: Fixture;
let tech: string;
beforeAll(async () => {
  f = await startFixture();
  tech = (
    await f.admin.query('SELECT person_id FROM login WHERE username = $1', ['plant-a-technician'])
  ).rows[0].person_id as string;
  await f.admin.query(
    `INSERT INTO list_item (tenant_id, list, code, label) VALUES ($1, 'task_reason', 'spare', 'Waiting for spare')`,
    [A],
  );
}, 180_000);
afterAll(async () => f.stop());

let keys = 0;
const post = (url: string, payload: object, token = f.tokens.technician!) =>
  f.app.inject({
    method: 'POST',
    url,
    headers: {
      host: 'plant-a.localhost',
      'content-type': 'application/json',
      authorization: `Bearer ${token}`,
      'idempotency-key': `clock-${(keys += 1)}`,
    },
    payload: token === f.tokens.technician ? { personId: tech, ...payload } : payload,
  });
const get = async (url: string) => (await f.call('GET', url, f.tokens.head!)).json();

/** A breakdown closed with a task left on it; returns the breakdown and the task. */
async function taskOn(code: string): Promise<{ parent: string; task: string }> {
  const machine = (await f.call('POST', '/api/v1/machines', f.tokens.head!, { code })).json();
  const raised = await post(
    '/api/v1/tickets',
    { kind: 'stopped', machineId: machine.id, problem: 'Spindle noise' },
    f.tokens.head!,
  );
  expect(raised.statusCode, raised.body).toBe(201);
  const parent = raised.json().ticket.id as string;
  expect((await post(`/api/v1/tickets/${parent}/start`, {})).statusCode).toBe(200);
  const closed = await post(`/api/v1/tickets/${parent}/close`, {
    kind: 'no_report',
    note: 'Running',
    task: { text: 'Taper grinding of spindle', reasonCode: 'spare' },
  });
  expect(closed.statusCode, closed.body).toBe(200);
  return { parent, task: closed.json().task.id as string };
}

describe('a follow-up task timed by the clock', () => {
  it('machine stopped: start to done becomes the task minutes and the line on the breakdown', async () => {
    const { parent, task } = await taskOn('TC-1');
    const started = await post(`/api/v1/tickets/${task}/start`, { machineStopped: true });
    expect(started.statusCode, started.body).toBe(200);
    // The work began 25 minutes ago: the start line moved back, as if it was tapped then.
    await f.admin.query(
      `UPDATE ticket_event SET at = at - interval '25 minutes' WHERE ticket_id = $1 AND type = 'start'`,
      [task],
    );
    const done = await post(`/api/v1/tickets/${task}/close`, {
      kind: 'done',
      note: 'Spindle installed',
    });
    expect(done.statusCode, done.body).toBe(200);

    const child = await get(`/api/v1/tickets/${task}`);
    expect(child.ticket.taskDownMin).toBe(25);
    expect(child.events.find((e: { type: string }) => e.type === 'start')).toMatchObject({
      machineStopped: true,
    });
    const line = (await get(`/api/v1/tickets/${parent}`)).events.findLast(
      (e: { type: string }) => e.type === 'task',
    );
    expect(line.task).toMatchObject({ stage: 'done', downMin: 25 });
  });

  it('machine running: the time is kept, no downtime is added', async () => {
    const { parent, task } = await taskOn('TC-2');
    expect(
      (await post(`/api/v1/tickets/${task}/start`, { machineStopped: false })).statusCode,
    ).toBe(200);
    expect(
      (await post(`/api/v1/tickets/${task}/close`, { kind: 'done', note: 'Ordered' })).statusCode,
    ).toBe(200);
    expect((await get(`/api/v1/tickets/${task}`)).ticket.taskDownMin).toBe(0);
    const parentDetail = await get(`/api/v1/tickets/${parent}`);
    expect(parentDetail.tasks[0].taskDownMin).toBe(0);
  });
});
