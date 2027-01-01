import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  travelClaimSchema,
  travelMineSchema,
  travelRequestsSchema,
  travelTeamSchema,
} from '@uptimo/shared';
import { A, startFixture, type Fixture } from './plant-settings-fixture.js';

/**
 * Travel claims (ADR 0420, migration 0170): rates set in Settings by the head or admin, trips logged by the person
 * (or by a supervisor "For:" them) at the rate of the day, the month sent and signed in the company's steps, refused and sent again, locked once approved, the team's
 * month, the PDF and Excel, and the rails (rights, own trips only, no shared login, other plant).
 */

let f: Fixture;
const T = '/api/v1/travel';
const tok = (role: string) => f.tokens[role]!;
const MONTH = '2026-12';
const trip = (over: Record<string, unknown> = {}) => ({
  date: '2026-12-02',
  from: 'Plant 1',
  to: 'Plant 2',
  times: 2,
  kmEach: 4,
  vehicle: 'two_wheeler',
  ...over,
});

beforeAll(async () => {
  f = await startFixture();
}, 180_000);
afterAll(() => f.stop());

describe('travel rates', () => {
  it('start at Rs 3.75 and Rs 7 per km until the company sets its own', async () => {
    const rates = await f.call('GET', `${T}/rates`, tok('technician'));
    expect(rates.statusCode, rates.body).toBe(200);
    expect(rates.json()).toEqual({ twoWheeler: 375, fourWheeler: 700 });
  });

  it('are set by the head or admin only (whoever runs Settings), with an audit line', async () => {
    const no = await f.call('PUT', `${T}/rates`, tok('plant_head'), {
      twoWheeler: 375,
      fourWheeler: null,
    });
    expect(no.statusCode).toBe(403);
    const yes = await f.call('PUT', `${T}/rates`, tok('head'), {
      twoWheeler: 375,
      fourWheeler: null,
    });
    expect(yes.statusCode, yes.body).toBe(200);
    const off = await f.call(
      'POST',
      `${T}/trips`,
      tok('technician'),
      trip({ vehicle: 'four_wheeler' }),
    );
    expect(off.statusCode).toBe(422);
    expect(off.json().error.field).toBe('vehicle');
    const audit = await f.admin.query(
      "SELECT count(*)::int AS n FROM audit_log WHERE tenant_id = $1 AND action = 'travel.rates'",
      [A],
    );
    expect(audit.rows[0].n).toBe(1);
  });
});

describe('logging trips', () => {
  let tripId = '';

  it('saves a trip at the rate of the day: 2 × 4 km at Rs 3.75 is Rs 30', async () => {
    const made = await f.call('POST', `${T}/trips`, tok('technician'), trip());
    expect(made.statusCode, made.body).toBe(201);
    expect(made.json()).toMatchObject({ km: 8, ratePaise: 375, amountPaise: 3000 });
    tripId = made.json().id as string;
    await f.call(
      'POST',
      `${T}/trips`,
      tok('technician'),
      trip({ date: '2026-12-03', to: 'Vendor', times: 1, kmEach: 48 }),
    );
  });

  it('keeps the old rate on a saved trip when the rate changes', async () => {
    await f.call('PUT', `${T}/rates`, tok('admin'), { twoWheeler: 400, fourWheeler: 900 });
    const mine = await f.call('GET', `${T}/mine?month=${MONTH}`, tok('technician'));
    expect(mine.statusCode, mine.body).toBe(200);
    const body = travelMineSchema.parse(mine.json());
    expect(body.claim.trips.map((t) => t.ratePaise)).toEqual([375, 375]);
    expect(body.claim.totals).toEqual({ trips: 2, times: 3, km: 56, amountPaise: 21000 });
    expect(body.claim).toMatchObject({ status: 'draft', mine: true, canEdit: true, canSend: true });
    expect(body.routes.map((r) => r.to)).toEqual(['Vendor', 'Plant 2']);
  });

  it("refuses a future date, someone else's trip, and a shared login", async () => {
    expect(
      (await f.call('POST', `${T}/trips`, tok('technician'), trip({ date: '2099-01-01' })))
        .statusCode,
    ).toBe(422);
    expect(
      (await f.call('PUT', `${T}/trips/${tripId}`, tok('supervisor'), trip())).statusCode,
    ).toBe(404);
    expect((await f.call('DELETE', `${T}/trips/${tripId}`, tok('supervisor'))).statusCode).toBe(
      404,
    );
    // a shared login has no travel at all (Change person asks for no PIN): reads and writes are 403
    expect((await f.call('POST', `${T}/trips`, tok('shared-head'), trip())).statusCode).toBe(403);
    expect((await f.call('GET', `${T}/mine`, tok('shared-head'))).statusCode).toBe(403);
    expect((await f.call('GET', `${T}/team`, tok('shared-head'))).statusCode).toBe(403);
    expect((await f.call('GET', `${T}/mine`, tok('operator'))).statusCode).toBe(403);
    expect((await f.call('GET', `${T}/mine`, tok('board'))).statusCode).toBe(403);
  });

  it('changes and removes its own trip while the month is not sent', async () => {
    const changed = await f.call(
      'PUT',
      `${T}/trips/${tripId}`,
      tok('technician'),
      trip({ times: 3 }),
    );
    expect(changed.statusCode, changed.body).toBe(200);
    // a change keeps the rate the trip was logged at (Rs 3.75), not the rate set since (Rs 4)
    expect(changed.json()).toMatchObject({ km: 12, ratePaise: 375, amountPaise: 4500 });
    const car = await f.call(
      'PUT',
      `${T}/trips/${tripId}`,
      tok('technician'),
      trip({ times: 3, vehicle: 'four_wheeler' }),
    );
    // a new vehicle takes today's rate for it
    expect(car.json()).toMatchObject({ ratePaise: 900 });
    await f.call('PUT', `${T}/trips/${tripId}`, tok('technician'), trip({ times: 3 }));
    // a change cannot move the trip into someone else's month
    const head = await f.admin.query("SELECT person_id FROM login WHERE username = 'plant-a-head'");
    const moved = await f.call(
      'PUT',
      `${T}/trips/${tripId}`,
      tok('technician'),
      trip({ times: 3, personId: head.rows[0].person_id }),
    );
    expect(moved.statusCode).toBe(422);
    expect(moved.json().error.field).toBe('personId');
    const extra = await f.call(
      'POST',
      `${T}/trips`,
      tok('technician'),
      trip({ date: '2026-12-04' }),
    );
    expect(
      (await f.call('DELETE', `${T}/trips/${extra.json().id}`, tok('technician'))).statusCode,
    ).toBe(200);
  });
});

describe('sending and signing a month', () => {
  let claimId = '';

  it('sends the month; the head signs it (the default single step)', async () => {
    const sent = await f.call('POST', `${T}/send`, tok('technician'), {
      month: MONTH,
      remark: 'Vendor visits',
    });
    expect(sent.statusCode, sent.body).toBe(200);
    const claim = travelClaimSchema.parse(sent.json());
    claimId = claim.id!;
    const audited = await f.admin.query(
      "SELECT count(*)::int AS n FROM audit_log WHERE entity_id = $1 AND action = 'travel.send'",
      [claimId],
    );
    expect(audited.rows[0].n).toBe(1);
    expect(claim).toMatchObject({ status: 'waiting', canEdit: false, remark: 'Vendor visits' });
    expect(claim.steps.map((s) => s.label)).toEqual(['Approved by']);
    const locked = await f.call(
      'POST',
      `${T}/trips`,
      tok('technician'),
      trip({ date: '2026-12-09' }),
    );
    expect(locked.statusCode).toBe(409);
  });

  it("shows the team's month to a supervisor, who may not sign the default step", async () => {
    const team = await f.call('GET', `${T}/team?month=${MONTH}`, tok('supervisor'));
    expect(team.statusCode, team.body).toBe(200);
    const body = travelTeamSchema.parse(team.json());
    expect(body.rows).toHaveLength(1);
    expect(body.rows[0]).toMatchObject({
      status: 'waiting',
      waitingFor: 'Approved by',
      canSign: false,
      km: 60,
    });
    const sign = await f.call('POST', `${T}/claims/${claimId}/sign`, tok('supervisor'), {
      decision: 'approved',
    });
    expect(sign.statusCode).toBe(403);
    expect((await f.call('GET', `${T}/team`, tok('technician'))).statusCode).toBe(403);
  });

  it('a refusal gives the month back; sent again, it is approved and locked', async () => {
    const refused = await f.call('POST', `${T}/claims/${claimId}/sign`, tok('head'), {
      decision: 'refused',
      note: 'Date of the vendor trip?',
    });
    expect(refused.statusCode, refused.body).toBe(200);
    expect(refused.json()).toMatchObject({
      status: 'refused',
      refusal: { note: 'Date of the vendor trip?' },
    });
    const mine = travelMineSchema.parse(
      (await f.call('GET', `${T}/mine?month=${MONTH}`, tok('technician'))).json(),
    );
    expect(mine.claim).toMatchObject({
      status: 'refused',
      canEdit: true,
      canSend: true,
      sentAt: null,
    });
    expect(
      (await f.call('POST', `${T}/send`, tok('technician'), { month: MONTH })).statusCode,
    ).toBe(200);
    const approved = await f.call('POST', `${T}/claims/${claimId}/sign`, tok('head'), {
      decision: 'approved',
    });
    expect(approved.json()).toMatchObject({ status: 'approved', refusal: null });
    expect(approved.json().steps[0].signoff.byName).toBe('plant-a head');
    const again = await f.call('POST', `${T}/claims/${claimId}/sign`, tok('admin'), {
      decision: 'approved',
    });
    expect(again.statusCode).toBe(403);
  });

  it("follows the company's steps: a check, and the head only above an amount", async () => {
    await f.admin.query(
      `INSERT INTO setting (tenant_id, key, value) VALUES ($1, 'approval_steps', $2)
       ON CONFLICT (tenant_id, key) DO UPDATE SET value = EXCLUDED.value`,
      [
        A,
        JSON.stringify({
          travel: [
            { key: 'check', label: 'Checked by', roles: ['supervisor'] },
            { key: 'approve', label: 'Approved by', roles: ['head'], over: 100 },
          ],
        }),
      ],
    );
    await f.call('POST', `${T}/trips`, tok('supervisor'), trip({ date: '2026-12-10', kmEach: 10 }));
    const sent = travelClaimSchema.parse(
      (await f.call('POST', `${T}/send`, tok('supervisor'), { month: MONTH })).json(),
    );
    expect(sent.steps.map((s) => s.key)).toEqual(['check']);
    expect(
      (
        await f.call('POST', `${T}/claims/${sent.id}/sign`, tok('supervisor'), {
          decision: 'approved',
        })
      ).statusCode,
    ).toBe(403);
    const other = await f.call('GET', `${T}/claims/${sent.id}`, tok('technician'));
    expect(other.statusCode).toBe(404);
  });

  it("keeps the other plant's claims out of sight", async () => {
    expect((await f.call('GET', `${T}/claims/${claimId}`, tok('b-admin'))).statusCode).toBe(404);
    const team = travelTeamSchema.parse(
      (await f.call('GET', `${T}/team?month=${MONTH}`, tok('b-admin'))).json(),
    );
    expect(team.rows).toEqual([]);
  });

  it('makes the team Excel', async () => {
    const xlsx = await f.call('GET', `${T}/team/xlsx?month=${MONTH}`, tok('head'));
    expect(xlsx.statusCode).toBe(200);
    expect(xlsx.headers['content-type']).toContain('spreadsheetml');
    expect(xlsx.rawPayload.subarray(0, 2).toString()).toBe('PK');
  });
});

describe('logging for someone ("For:" on New request)', () => {
  const NOV = '2026-11';
  let operator = '';
  beforeAll(async () => {
    const row = await f.admin.query(
      "SELECT person_id FROM login WHERE username = 'plant-a-operator'",
    );
    operator = row.rows[0].person_id as string;
  });

  it('lets a supervisor log and send a month for a person with no Desk, checked in their name', async () => {
    const made = await f.call(
      'POST',
      `${T}/trips`,
      tok('supervisor'),
      trip({ date: '2026-11-03', kmEach: 20, personId: operator }),
    );
    expect(made.statusCode, made.body).toBe(201);
    const month = await f.call(
      'GET',
      `${T}/mine?month=${NOV}&person=${operator}`,
      tok('supervisor'),
    );
    expect(month.statusCode, month.body).toBe(200);
    const claim = travelMineSchema.parse(month.json()).claim;
    expect(claim.person.id).toBe(operator);
    expect(claim).toMatchObject({ mine: false, canEdit: true });
    expect(claim.trips).toHaveLength(1);
    const sent = await f.call('POST', `${T}/send`, tok('supervisor'), {
      month: NOV,
      personId: operator,
    });
    expect(sent.statusCode, sent.body).toBe(200);
    // the steps left by the test above: a supervisor checks, the head approves over Rs 100. This month is Rs 150,
    // so both apply; the supervisor who filed it has checked it (signed in their name, as for leave, ADR 0431),
    // and the head's step still needs someone else
    const filed = travelClaimSchema.parse(sent.json());
    expect(filed).toMatchObject({ status: 'waiting', signStep: null });
    expect(filed.steps.map((s) => [s.key, s.signoff?.decision ?? null])).toEqual([
      ['check', 'approved'],
      ['approve', null],
    ]);
    const own = await f.call('POST', `${T}/claims/${claim.id}/sign`, tok('supervisor'), {
      decision: 'approved',
    });
    expect(own.statusCode).toBe(403);
    const signed = await f.call('POST', `${T}/claims/${claim.id}/sign`, tok('head'), {
      decision: 'approved',
    });
    expect(signed.statusCode, signed.body).toBe(200);
    expect(signed.json().status).toBe('approved');
    await f.admin.query("DELETE FROM setting WHERE tenant_id = $1 AND key = 'approval_steps'", [A]);
  });

  it('lists claims as rows of My requests: the filer sees none to sign, the head sees the waiting one', async () => {
    await f.call(
      'POST',
      `${T}/trips`,
      tok('supervisor'),
      trip({ date: '2026-10-05', personId: operator }),
    );
    await f.call('POST', `${T}/send`, tok('supervisor'), { month: '2026-10', personId: operator });
    const head = await f.call('GET', `${T}/requests`, tok('head'));
    expect(head.statusCode, head.body).toBe(200);
    const mine = travelRequestsSchema.parse(head.json());
    expect(mine.canLogForOthers).toBe(true);
    const row = mine.toSign.find((r) => r.personId === operator);
    expect(row).toMatchObject({ month: '2026-10', status: 'waiting', canSign: true, trips: 1 });
    const filer = travelRequestsSchema.parse(
      (await f.call('GET', `${T}/requests`, tok('supervisor'))).json(),
    );
    expect(filer.toSign.some((r) => r.personId === operator)).toBe(false);
    const tech = travelRequestsSchema.parse(
      (await f.call('GET', `${T}/requests`, tok('technician'))).json(),
    );
    expect(tech).toMatchObject({ canLog: true, canLogForOthers: false, toSign: [] });
    expect(tech.mine.length).toBeGreaterThan(0);
    expect((await f.call('GET', `${T}/requests`, tok('shared-head'))).statusCode).toBe(403);
  });

  it("refuses a technician logging someone else's trip, and an unknown person", async () => {
    const other = await f.call(
      'POST',
      `${T}/trips`,
      tok('technician'),
      trip({ date: '2026-11-04', personId: operator }),
    );
    expect(other.statusCode).toBe(403);
    const unknown = await f.call(
      'POST',
      `${T}/trips`,
      tok('supervisor'),
      trip({ date: '2026-11-04', personId: '00000000-0000-4000-8000-000000000999' }),
    );
    expect(unknown.statusCode).toBe(422);
    expect(unknown.json().error.field).toBe('personId');
  });
});

describe('locked trips', () => {
  it('cannot change a trip of an approved month', async () => {
    const row = await f.admin.query(
      `SELECT t.id FROM travel_trip t JOIN travel_claim c ON c.id = t.claim_id
        WHERE c.status = 'approved' AND t.made_by_login_id = (SELECT id FROM login WHERE username = $1)
        LIMIT 1`,
      ['plant-a-technician'],
    );
    const id = row.rows[0].id as string;
    expect((await f.call('PUT', `${T}/trips/${id}`, tok('technician'), trip())).statusCode).toBe(
      409,
    );
  });
});
