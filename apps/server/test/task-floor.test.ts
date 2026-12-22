import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { A, startFixture, type Fixture } from './plant-settings-fixture.js';

/** Bhaven's note D9: production sees the tasks left on its complaints, unless maintenance keeps one internal. */
let f: Fixture;
let tech: string;
let operator: string;
const personOf = async (username: string) =>
  (await f.admin.query('SELECT person_id FROM login WHERE username = $1', [username])).rows[0]
    .person_id as string;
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
      'idempotency-key': `floor-${(keys += 1)}`,
    },
    payload,
  });

/** A complaint the operator raised, closed by maintenance with a task left on it. */
async function complaintWithTask(code: string, internal: boolean): Promise<string> {
  const machine = (await f.call('POST', '/api/v1/machines', f.tokens.head!, { code })).json();
  const raised = await post(f.tokens.operator!, '/api/v1/tickets', {
    kind: 'stopped',
    machineId: machine.id,
    problem: 'Conveyor stopped',
  });
  expect(raised.statusCode, raised.body).toBe(201);
  const id = raised.json().ticket.id as string;
  const tech_ = { personId: tech };
  expect((await post(f.tokens.technician!, `/api/v1/tickets/${id}/start`, tech_)).statusCode).toBe(
    200,
  );
  const closed = await post(f.tokens.technician!, `/api/v1/tickets/${id}/close`, {
    ...tech_,
    kind: 'no_report',
    note: 'Running',
    task: {
      text: `New conveyor for ${code}`,
      reasonCode: 'spare',
      ...(internal ? { internal } : {}),
    },
  });
  expect(closed.statusCode, closed.body).toBe(200);
  return id;
}

const listed = async (token: string) => {
  const res = await f.call('GET', `/api/v1/tickets?raisedBy=${operator}`, token);
  expect(res.statusCode, res.body).toBe(200);
  return res.json().items as { id: string; followUps?: { text: string; internal: boolean }[] }[];
};

describe('follow-up tasks on the complaint lists', () => {
  it('production sees a task under its complaint, pending; an internal one stays with maintenance', async () => {
    const shown = await complaintWithTask('FL-1', false);
    const kept = await complaintWithTask('FL-2', true);

    const floor = await listed(f.tokens.operator!);
    expect(floor.find((row) => row.id === shown)?.followUps).toEqual([
      expect.objectContaining({ text: 'New conveyor for FL-1', state: 'pending', internal: false }),
    ]);
    expect(floor.find((row) => row.id === kept)?.followUps).toBeUndefined();

    const desk = await listed(f.tokens.head!);
    expect(desk.find((row) => row.id === kept)?.followUps).toEqual([
      expect.objectContaining({ text: 'New conveyor for FL-2', internal: true }),
    ]);
  });
});
