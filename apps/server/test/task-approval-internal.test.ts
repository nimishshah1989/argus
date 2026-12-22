import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { A, startFixture, type Fixture } from './plant-settings-fixture.js';

/**
 * Bhaven's notes D9 and D11 together: a task maintenance keeps internal is never put to production, so it asks for no
 * OK when done and never shows in the reporter's My complaints.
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
      'idempotency-key': `internal-${(keys += 1)}`,
    },
    payload,
  });
const get = async (token: string, url: string) => (await f.call('GET', url, token)).json();
async function personOf(username: string): Promise<string> {
  return (await f.admin.query('SELECT person_id FROM login WHERE username = $1', [username]))
    .rows[0].person_id as string;
}

/** Production reports a breakdown; maintenance closes it leaving a task, then does the task. */
async function doneTask(
  code: string,
  internal: boolean,
): Promise<{ parentId: string; taskId: string }> {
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
    task: {
      text: 'Replace the spindle bearing',
      reasonCode: 'spare',
      expectedOn: '2999-01-01',
      ...(internal ? { internal } : {}),
    },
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

describe('an internal follow-up task asks production for nothing (D9 with D11)', () => {
  it('a done internal task asks no OK and stays out of My complaints; a shown task still asks', async () => {
    const kept = await doneTask('TI-1', true);
    const keptTask = await get(f.tokens.head!, `/api/v1/tickets/${kept.taskId}`);
    expect(keptTask.ticket.handback?.status ?? null).not.toBe('requested');
    const shown = await doneTask('TI-2', false);
    const shownTask = await get(f.tokens.head!, `/api/v1/tickets/${shown.taskId}`);
    expect(shownTask.ticket.handback).toMatchObject({ status: 'requested' });
    const mine = await get(f.tokens.operator!, `/api/v1/tickets?raisedBy=${operator}`);
    const ids = mine.items.map((item: { id: string }) => item.id);
    expect(ids).toContain(shown.taskId);
    expect(ids).not.toContain(kept.taskId);
  });
});
