import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { historyLineText, historyLines } from '@uptimo/shared';
import { A, startFixture, type Fixture } from './plant-settings-fixture.js';
import { ticketStory } from '../src/modules/tickets/story.js';

/**
 * Re-test of Bhaven's note D11: production's OK on a task reaches the breakdown's work history, the lines the WhatsApp
 * message and the ticket PDF print, and a done task's line does not repeat its expected date.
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
      'idempotency-key': `answer-${(keys += 1)}`,
    },
    payload,
  });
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
    task: {
      text: 'Replace the spindle bearing',
      reasonCode: 'spare',
      expectedOn: '2999-01-01',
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

describe("production's OK on a task in the breakdown's history (D11 re-test)", () => {
  it('prints "Production OK on the task" with who said it, after "Task done"', async () => {
    const { parentId, taskId } = await doneTask('TH-1');
    const ok = await post(f.tokens.operator!, `/api/v1/tickets/${taskId}/handback`, {
      personId: operator,
      response: 'confirmed',
    });
    expect(ok.statusCode, ok.body).toBe(200);
    const client = await f.admin.connect();
    try {
      const story = await ticketStory(client, parentId, A);
      const lines = historyLines(story.events, {
        names: { [operator]: 'Operator', [tech]: 'Tech' },
      }).map(historyLineText);
      const done = lines.findIndex((line) => line.includes('Task done'));
      const answer = lines.findIndex((line) =>
        line.includes('Production OK on the task - Operator'),
      );
      expect(done, lines.join('\n')).toBeGreaterThan(-1);
      expect(answer).toBeGreaterThan(done);
      expect(lines[done]).not.toContain('expected');
    } finally {
      client.release();
    }
  });
});
