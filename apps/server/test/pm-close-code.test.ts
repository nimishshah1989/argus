// ADR 0180: a PM job closed from the phone sends no failure code, and every figure tells planned work from a
// breakdown by the report's code (`maintCode === 'PM'`). The store gives a PM job's report the plant's PM code when
// the close names none, so a done visit never counts as a breakdown. A code the close does name is kept, and a plant
// whose list has no PM code keeps NULL (pm-close.test.ts).
import { withTenant } from '@uptimo/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { raisePlannedTicket } from '../src/modules/tickets/index.js';
import { A, SEG_A, startFixture, type Fixture, type Res } from './plant-settings-fixture.js';

const HOST = 'plant-a.localhost';
let f: Fixture;
let keyCounter = 0;

function post(url: string, token: string, payload: object): Promise<Res> {
  keyCounter += 1;
  return f.app.inject({
    method: 'POST',
    url,
    headers: {
      host: HOST,
      'content-type': 'application/json',
      authorization: `Bearer ${token}`,
      'idempotency-key': `pmcode-${keyCounter}`,
    },
    payload,
  });
}

async function machineWithPlan(code: string): Promise<string> {
  const machineId = (
    await f.admin.query(
      "INSERT INTO machine (tenant_id, code, segment_id, cell) VALUES ($1, $2, $3, 'Cell 1') RETURNING id",
      [A, code, SEG_A],
    )
  ).rows[0].id as string;
  await f.admin.query(
    `INSERT INTO pm_plan (tenant_id, machine_id, title, interval_days, checklist, active)
     VALUES ($1, $2, 'Preventive maintenance', 90, $3, true)`,
    [A, machineId, JSON.stringify([{ id: '1', kind: 'tick', point: 1 }])],
  );
  return machineId;
}

async function startedPmJob(machineId: string): Promise<string> {
  const ticket = await withTenant(f.db.app, A, (client) =>
    raisePlannedTicket(client, {
      tenantId: A,
      machineId,
      channel: 'pm',
      problem: 'PM due: Preventive maintenance',
    }),
  );
  const started = await post(`/api/v1/tickets/${ticket.id}/start`, f.tokens.technician!, {});
  expect(started.statusCode, started.body).toBe(200);
  return ticket.id;
}

/** What the phone's PM close sends (web `pmDraft.ts`): the tick list, and no code. */
const phoneClose = (extra: Record<string, unknown> = {}) => ({
  kind: 'report',
  at: new Date().toISOString(),
  report: {
    pmReport: { total: 1, undone: [], readings: {}, comments: null, doneBy: null },
    ...extra,
  },
});

async function codesOf(ticketId: string) {
  return (
    await f.admin.query(
      'SELECT maint_code, failure_component FROM breakdown_report WHERE ticket_id = $1',
      [ticketId],
    )
  ).rows[0] as { maint_code: string | null; failure_component: string | null };
}

beforeAll(async () => {
  f = await startFixture();
  await f.admin.query(
    `INSERT INTO list_item (tenant_id, list, code, label) VALUES
       ($1, 'failure_code', 'E', 'Electrical'), ($1, 'failure_code', 'PM', 'Preventive Maintenance')`,
    [A],
  );
}, 180_000);

afterAll(async () => f.stop());

describe('a PM job closed from the phone is filed under PM (ADR 0180)', () => {
  it('gives the report the PM code when the close names none', async () => {
    const id = await startedPmJob(await machineWithPlan('PMC-01'));
    const closed = await post(`/api/v1/tickets/${id}/close`, f.tokens.head!, phoneClose());
    expect(closed.statusCode, closed.body).toBe(200);
    expect(await codesOf(id)).toEqual({ maint_code: 'PM', failure_component: 'PM' });
  });

  it('keeps a code the close does name', async () => {
    const id = await startedPmJob(await machineWithPlan('PMC-02'));
    const closed = await post(
      `/api/v1/tickets/${id}/close`,
      f.tokens.head!,
      phoneClose({ failureComponent: 'E' }),
    );
    expect(closed.statusCode, closed.body).toBe(200);
    expect(await codesOf(id)).toEqual({ maint_code: 'E', failure_component: 'E' });
  });

  it('never puts the PM code on a breakdown', async () => {
    const machineId = await machineWithPlan('PMC-03');
    const raised = await post('/api/v1/tickets', f.tokens.operator!, {
      machineId,
      kind: 'stopped',
      problem: 'Spindle alarm',
    });
    expect(raised.statusCode, raised.body).toBe(201);
    const id = raised.json().ticket.id as string;
    expect((await post(`/api/v1/tickets/${id}/start`, f.tokens.technician!, {})).statusCode).toBe(
      200,
    );
    const closed = await post(`/api/v1/tickets/${id}/close`, f.tokens.head!, {
      kind: 'report',
      report: { correctiveAction: 'Reset the drive', failureComponent: 'E' },
    });
    expect(closed.statusCode, closed.body).toBe(200);
    expect((await codesOf(id)).maint_code).toBe('E');
  });
});
