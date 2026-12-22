import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { A, startFixture, type Fixture } from './plant-settings-fixture.js';

/**
 * Bhaven's 22 Dec note D11: a follow-up task, once done, waits for production's OK through the same Fixed / Not fixed
 * answer as the breakdown. It shows in the reporter's My complaints, the reporter may answer it, the breakdown's
 * task list says waiting / OK by whom and when, and an unanswered OK never keeps the machine down.
 */
let f: Fixture;
let tech: string;
let operator: string;
beforeAll(async () => {
  f = await startFixture();
  tech = await personOf('plant-a-technician');
  operator = await personOf('plant-a-operator');
  await f.admin.query(
    `INSERT INTO list_item (tenant_id, list, code, label) VALUES ($1, 'task_reason', 'spare', 'Waiting for spare')`,
    [A],
  );
}, 180_000);
afterAll(async () => f.stop());

let keys = 0;
const post = (token: string, url: string, payload: object) =>
  f.app.inject({
    method: 'POST',
    url,
    headers: {
      host: 'plant-a.localhost',
      'content-type': 'application/json',
      authorization: `Bearer ${token}`,
      'idempotency-key': `approval-${(keys += 1)}`,
    },
    payload,
  });
const get = async (token: string, url: string) => (await f.call('GET', url, token)).json();
async function personOf(username: string): Promise<string> {
  return (await f.admin.query('SELECT person_id FROM login WHERE username = $1', [username]))
    .rows[0].person_id as string;
}

/** Production reports a breakdown; maintenance closes it leaving a task, then does the task. */
async function doneTask(code: string): Promise<{ parentId: string; taskId: string }> {
  const machine = (await f.call('POST', '/api/v1/machines', f.tokens.head!, { code })).json();
  const raised = await post(f.tokens.operator!, '/api/v1/tickets', {
    kind: 'stopped',
    machineId: machine.id,
    problem: 'Spindle noise',
    personId: operator,
  });
  expect(raised.statusCode, raised.body).toBe(201);
  const parentId = raised.json().ticket.id as string;
  const tk = f.tokens.technician!;
  expect((await post(tk, `/api/v1/tickets/${parentId}/start`, { personId: tech })).statusCode).toBe(
    200,
  );
  const left = await post(tk, `/api/v1/tickets/${parentId}/close`, {
    personId: tech,
    kind: 'no_report',
    note: 'Running, bearing to change',
    task: { text: 'Replace the spindle bearing', reasonCode: 'spare', expectedOn: '2999-01-01' },
  });
  expect(left.statusCode, left.body).toBe(200);
  const taskId = left.json().task.id as string;
  const done = await post(tk, `/api/v1/tickets/${taskId}/close`, {
    personId: tech,
    kind: 'done',
    note: 'Bearing replaced',
  });
  expect(done.statusCode, done.body).toBe(200);
  return { parentId, taskId };
}

describe("a done follow-up task waits for production's OK (D11)", () => {
  it('asks production, shows in the reporter’s My complaints and on the breakdown as waiting', async () => {
    const { parentId, taskId } = await doneTask('TA-1');
    const task = await get(f.tokens.head!, `/api/v1/tickets/${taskId}`);
    expect(task.ticket.handback).toMatchObject({ status: 'requested' });
    const mine = await get(f.tokens.operator!, `/api/v1/tickets?raisedBy=${operator}`);
    expect(mine.items.map((item: { id: string }) => item.id)).toEqual(
      expect.arrayContaining([parentId, taskId]),
    );
    const parent = await get(f.tokens.head!, `/api/v1/tickets/${parentId}`);
    expect(parent.tasks[0].production).toEqual({ state: 'waiting', byPersonId: null, at: null });
  });

  it('the reporter answers it like their own ticket, and the breakdown says who and when', async () => {
    const { parentId, taskId } = await doneTask('TA-2');
    const ok = await post(f.tokens.operator!, `/api/v1/tickets/${taskId}/handback`, {
      personId: operator,
      response: 'confirmed',
    });
    expect(ok.statusCode, ok.body).toBe(200);
    const parent = await get(f.tokens.head!, `/api/v1/tickets/${parentId}`);
    expect(parent.tasks[0].production).toMatchObject({ state: 'confirmed', byPersonId: operator });
    expect(parent.tasks[0].production.at).toEqual(expect.any(String));
  });

  it('a task closed without being done asks nobody', async () => {
    const machine = (
      await f.call('POST', '/api/v1/machines', f.tokens.head!, { code: 'TA-3' })
    ).json();
    const raised = await post(f.tokens.operator!, '/api/v1/tickets', {
      kind: 'stopped',
      machineId: machine.id,
      problem: 'Noise',
      personId: operator,
    });
    const parentId = raised.json().ticket.id as string;
    const tk = f.tokens.technician!;
    await post(tk, `/api/v1/tickets/${parentId}/start`, { personId: tech });
    const left = await post(tk, `/api/v1/tickets/${parentId}/close`, {
      personId: tech,
      kind: 'no_report',
      note: 'x',
      task: { text: 'Check later', reasonCode: 'spare', expectedOn: '2999-01-01' },
    });
    const parent = await get(f.tokens.head!, `/api/v1/tickets/${parentId}`);
    expect(parent.tasks[0].production).toBeNull();
    const mine = await get(f.tokens.operator!, `/api/v1/tickets?raisedBy=${operator}`);
    expect(mine.items.map((item: { id: string }) => item.id)).not.toContain(left.json().task.id);
  });

  it('an unanswered OK does not keep the machine down: the machine has no open ticket', async () => {
    const { parentId } = await doneTask('TA-4');
    const parent = await get(f.tokens.head!, `/api/v1/tickets/${parentId}`);
    const open = await get(
      f.tokens.head!,
      `/api/v1/tickets?machineId=${parent.ticket.machineId}&status=open,working,waiting`,
    );
    expect(open.items).toEqual([]);
  });
});
