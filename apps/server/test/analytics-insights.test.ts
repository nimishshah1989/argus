import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withTenant } from '../src/kernel/index.js';
import { plantToday } from '../src/modules/plant/index.js';
import { A, M_FREE, M_USED, startFixture, type Fixture } from './plant-settings-fixture.js';

/**
 * The insight layer's routes (docs/plan/insights.md): `GET /analytics/insights` reads the ticket time split, the wait
 * events and the failure codes no figure reads; `POST /analytics/interventions` records a change for insight 10.
 * Plant A: one live breakdown on VC-01 today, 5 hours down, 1 hour waiting for a technician and a 2-hour spares wait.
 */

const URL = '/api/v1/analytics/insights';
const CHANGE = '/api/v1/analytics/interventions';

let f: Fixture;
let today: string;

async function seedLiveBreakdown(): Promise<void> {
  for (const [code, label] of [
    ['spindle', 'Spindle'],
    ['wear', 'Wear'],
  ])
    await f.admin.query(
      `INSERT INTO list_item (tenant_id, list, code, label) VALUES ($1, 'failure_code', $2, $3)
       ON CONFLICT (tenant_id, list, code) DO NOTHING`,
      [A, code, label],
    );
  const reported = `${today}T08:00:00+05:30`;
  const closed = `${today}T13:00:00+05:30`;
  const ticket = (
    await f.admin.query(
      `INSERT INTO ticket (tenant_id, ref, kind, status, machine_id, problem, reported_at, closed_at, severity,
                           raised_channel, response_min, active_min, wait_min, vendor_min, handover_wait_min,
                           downtime_min, repair_min, last_event_seq)
       VALUES ($1, 'BD-9001', 'stopped', 'closed', $2, 'Spindle noise', $3, $4, 'S3', 'floor',
               60, 120, 120, 0, 0, 300, 240, 3) RETURNING id`,
      [A, M_FREE, reported, closed],
    )
  ).rows[0].id as string;
  const events: [number, string, string, unknown][] = [
    [1, 'pause', `${today}T10:00:00+05:30`, { reason: 'spare', isVendor: false }],
    [2, 'resume', `${today}T12:00:00+05:30`, {}],
    [3, 'close', closed, {}],
  ];
  for (const [seq, type, at, payload] of events)
    await f.admin.query(
      `INSERT INTO ticket_event (tenant_id, ticket_id, seq, type, at, payload) VALUES ($1, $2, $3, $4, $5, $6)`,
      [A, ticket, seq, type, at, JSON.stringify(payload)],
    );
  await f.admin.query(
    `INSERT INTO breakdown_report (tenant_id, ticket_id, machine_id, date, shift_code, problem, downtime_min,
                                   maint_code, spare_used, failure_component, failure_mode)
     VALUES ($1, $2, $3, $4, 'DAY', 'Spindle noise', 300, 'BRG', 'Spindle bearing', 'spindle', 'wear')`,
    [A, ticket, M_FREE, today],
  );
}

const get = (token: string) => f.call('GET', URL, token);

beforeAll(async () => {
  f = await startFixture();
  today = await withTenant(f.db.app, A, (tx) => plantToday(tx, A));
  await seedLiveBreakdown();
}, 180_000);

afterAll(async () => f.stop());

describe('GET /analytics/insights', () => {
  it('splits the live breakdown into technician wait, spares wait and repair', async () => {
    const res = await get(f.tokens.head!);
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.asOf).toBe(today);
    expect(body.downtimeSplit.ticketIds).toHaveLength(1);
    expect(body.downtimeSplit.plant.hours).toEqual({
      response: 1,
      waiting: 2,
      vendor: 0,
      handover: 0,
      repair: 2,
    });
    expect(body.waits.totalHours).toBe(2);
    expect(body.waits.byReason[0]).toMatchObject({ key: 'spare', waits: 1, hours: 2 });
    expect(body.failureModes.coded).toBe(1);
    expect(body.failureModes.components[0]).toMatchObject({
      component: 'Spindle',
      topMode: 'Wear',
    });
    expect(
      body.dataHealth.gaps.find((g: { key: string }) => g.key === 'failure-codes').missing,
    ).toBe(1);
  });

  it('hides rupees from a reader who may not see money', async () => {
    // A paid spare on a machine under warranty raises a claim item that carries rupees.
    await f.admin.query(
      `INSERT INTO asset_register (tenant_id, kind, machine_id, vendor, starts_on) VALUES ($1, 'warranty', $2, 'Maker', '2020-01-01')`,
      [A, M_FREE],
    );
    await f.admin.query(`UPDATE breakdown_report SET spare_cost = 4500 WHERE tenant_id = $1`, [A]);
    type Item = { kind: string; size: { rupeesYear: number | null } };
    const claimOf = async (token: string) =>
      ((await get(token)).json().inbox as Item[]).find((i) => i.kind === 'warranty-claim');
    expect((await claimOf(f.tokens.head!))?.size.rupeesYear).toBe(4500);
    const hidden = await claimOf(f.tokens.supervisor!);
    expect(hidden).toBeDefined();
    expect(hidden?.size.rupeesYear).toBeNull();
  });

  it('refuses a role without analytics, and a bad date', async () => {
    expect((await get(f.tokens.operator!)).statusCode).toBe(403);
    expect((await f.call('GET', `${URL}?asOf=yesterday`, f.tokens.head!)).statusCode).toBe(422);
  });
});

describe('POST /analytics/interventions', () => {
  it('records a change for the maintenance head, audits it, and insight 10 reads it back', async () => {
    const res = await f.call('POST', CHANGE, f.tokens.head!, {
      machineId: M_FREE,
      changedOn: today,
      what: 'Spindle rebuilt',
      control: [M_USED],
    });
    expect(res.statusCode).toBe(201);
    const id = res.json().id as string;
    const audit = await f.admin.query(
      "SELECT action FROM audit_log WHERE entity = 'intervention' AND entity_id = $1",
      [id],
    );
    expect(audit.rows).toEqual([{ action: 'intervention.create' }]);
    const changes = (await get(f.tokens.head!)).json().changes;
    expect(changes[0]).toMatchObject({
      interventionId: id,
      what: 'Spindle rebuilt',
      verdict: 'too-early',
      control: { basis: 'chosen', machines: 1 },
    });
  });

  it('refuses a technician, a future date and a change with no machine or plan', async () => {
    const body = { machineId: M_FREE, changedOn: today, what: 'x' };
    expect((await f.call('POST', CHANGE, f.tokens.technician!, body)).statusCode).toBe(403);
    const future = await f.call('POST', CHANGE, f.tokens.head!, {
      ...body,
      changedOn: '2999-01-01',
    });
    expect(future.statusCode).toBe(422);
    const none = await f.call('POST', CHANGE, f.tokens.head!, { changedOn: today, what: 'x' });
    expect(none.statusCode).toBe(422);
  });

  it('refuses an impossible date, two targets, and a machine or comparison this plant does not hold', async () => {
    const post = (body: object) => f.call('POST', CHANGE, f.tokens.head!, body);
    const base = { machineId: M_FREE, changedOn: today, what: 'x' };
    expect((await post({ ...base, changedOn: '2026-02-31' })).statusCode).toBe(422);
    const plan = '00000000-0000-4000-8000-000000000001';
    expect((await post({ ...base, pmPlanId: plan })).statusCode).toBe(422);
    const stranger = '00000000-0000-4000-8000-000000000002';
    const machine = await post({ ...base, machineId: stranger });
    expect([machine.statusCode, machine.json().error.field]).toEqual([422, 'machineId']);
    const control = await post({ ...base, control: [stranger] });
    expect([control.statusCode, control.json().error.field]).toEqual([422, 'control']);
    expect((await f.call('GET', `${URL}?asOf=2026-02-31`, f.tokens.head!)).statusCode).toBe(422);
  });

  it('never shows one plant’s changes to another', async () => {
    const res = await f.call('GET', URL, f.tokens['b-admin']!);
    expect(res.statusCode).toBe(200);
    expect(res.json().changes).toEqual([]);
  });
});
