// Bug sweep 22 Dec: a technician's machine page showed "—" for what was done on every past breakdown and "no one is
// recorded" for who worked on it, because a report close leaves the ticket's close note empty and the list carried
// nothing from the breakdown report. The ticket list now carries the report's work: corrective action, done by and
// downtime. This drives the real raise → start → close-with-report path and reads the list as the technician does.
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { A, SEG_A, startFixture, type Fixture, type Res } from './plant-settings-fixture.js';

const HOST = 'plant-a.localhost';

let f: Fixture;
let keyCounter = 0;
let machineId = '';
let technicianPerson = '';

function post(url: string, token: string, payload: object): Promise<Res> {
  keyCounter += 1;
  return f.app.inject({
    method: 'POST',
    url,
    headers: {
      host: HOST,
      'content-type': 'application/json',
      authorization: `Bearer ${token}`,
      'idempotency-key': `wd-${keyCounter}`,
    },
    payload,
  });
}

async function raiseAndStart(problem: string): Promise<string> {
  const res = await post('/api/v1/tickets', f.tokens.technician!, {
    machineId,
    kind: 'stopped',
    problem,
  });
  expect(res.statusCode, res.body).toBe(201);
  const id = res.json().ticket.id as string;
  const started = await post(`/api/v1/tickets/${id}/start`, f.tokens.technician!, {});
  expect(started.statusCode, started.body).toBe(200);
  return id;
}

const listForMachine = (token: string) =>
  f.call('GET', `/api/v1/tickets?machineId=${machineId}&limit=200`, token);

beforeAll(async () => {
  f = await startFixture();
  await f.admin.query(
    "INSERT INTO list_item (tenant_id, list, code, label) VALUES ($1, 'failure_code', 'M', 'Mechanical')",
    [A],
  );
  machineId = randomUUID();
  await f.admin.query(
    "INSERT INTO machine (id, tenant_id, code, segment_id, cell) VALUES ($1, $2, 'WD-01', $3, 'Cell 1')",
    [machineId, A, SEG_A],
  );
  technicianPerson = (
    await f.admin.query(
      "SELECT person_id FROM login WHERE tenant_id = $1 AND role = 'technician' AND NOT shared LIMIT 1",
      [A],
    )
  ).rows[0].person_id as string;
}, 120_000);

afterAll(async () => f.stop());

describe('the ticket list carries what the breakdown report says was done', () => {
  it('gives a report-closed ticket its corrective action, done-by people and downtime', async () => {
    const id = await raiseAndStart('Oil leak at spindle');
    const closed = await post(`/api/v1/tickets/${id}/close`, f.tokens.technician!, {
      kind: 'report',
      report: {
        correctiveAction: 'Replaced spindle seal',
        failureComponent: 'M',
        downtimeMin: 42,
        doneByPersonIds: [technicianPerson],
      },
    });
    expect(closed.statusCode, closed.body).toBe(200);

    const res = await listForMachine(f.tokens.technician!);
    expect(res.statusCode, res.body).toBe(200);
    const item = (res.json().items as Array<Record<string, unknown>>).find((t) => t.id === id);
    expect(item?.closeNote ?? null).toBeNull();
    expect(item?.workDone).toEqual({
      correctiveAction: 'Replaced spindle seal',
      doneByPersonIds: [technicianPerson],
      downtimeMin: 42,
    });
  });

  it('leaves workDone off a ticket that is still open', async () => {
    const id = await raiseAndStart('Coolant pump noise');
    const res = await listForMachine(f.tokens.technician!);
    const item = (res.json().items as Array<Record<string, unknown>>).find((t) => t.id === id);
    expect(item).toBeDefined();
    expect(item).not.toHaveProperty('workDone');
  });
});
