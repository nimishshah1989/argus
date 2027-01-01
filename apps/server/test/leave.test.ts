import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { LeaveHomeReply, LeaveRequest } from '@uptimo/shared/leave';
import { withTenant } from '../src/kernel/index.js';
import { rosterAvailability } from '../src/modules/roster/index.js';
import { onLeave } from '../src/modules/leave/index.js';
import { A, startFixture, type Fixture, type Res } from './plant-settings-fixture.js';

/**
 * Leave requests (ADR 0431) on the company's approval steps (ADR 0430): asking, signing in order, refusing, taking
 * back, who sees the reason, and approved leave making a person away for PM dates. Names here are invented.
 */

const P = '/api/v1/leave';
let f: Fixture;
const personOf: Record<string, string> = {};

const home = async (role: string): Promise<LeaveHomeReply> =>
  (await f.call('GET', P, f.tokens[role]!)).json();
const file = (role: string, body: object): Promise<Res> => f.call('POST', P, f.tokens[role]!, body);
const signAs = (role: string, id: string, decision: 'approved' | 'refused', note?: string) =>
  f.call('POST', `${P}/${id}/sign`, f.tokens[role]!, { decision, ...(note ? { note } : {}) });
const putSetting = (key: string, value: unknown, role = 'admin') =>
  f.call('PUT', `/api/v1/settings/${key}`, f.tokens[role]!, { value });

const TYPES = {
  types: [
    { code: 'casual', label: 'Casual leave', daysPerYear: 7 },
    { code: 'unpaid', label: 'Without pay', daysPerYear: null },
  ],
  yearStartsMonth: 4,
};
const TWO_STEPS = {
  leave: [
    { key: 'check', label: 'Checked by', roles: ['supervisor'] },
    { key: 'approve', label: 'Approved by', roles: ['head', 'plant_head'], over: 2 },
  ],
};

beforeAll(async () => {
  f = await startFixture();
  const rows = await f.admin.query(
    `SELECT l.role, l.person_id FROM login l WHERE l.tenant_id = $1 AND NOT l.shared`,
    [A],
  );
  for (const r of rows.rows as { role: string; person_id: string }[])
    personOf[r.role] = r.person_id;
}, 240_000);

afterAll(async () => {
  await f?.stop();
});

describe('settings for leave and approvals', () => {
  it('runs on one plain type and one head step until the company sets its own', async () => {
    const h = await home('operator');
    expect(h.types.map((t) => t.code)).toEqual(['leave']);
    expect(h.steps.map((s) => s.roles)).toEqual([['head', 'plant_head', 'admin']]);
  });

  it('lets a head or admin set types and steps, not a supervisor, and refuses a broken value', async () => {
    expect((await putSetting('leave_types', TYPES, 'supervisor')).statusCode).toBe(403);
    expect((await putSetting('approval_steps', { leave: [] })).statusCode).toBe(422);
    expect(
      (
        await putSetting('approval_steps', {
          leave: [{ key: 'x', label: 'X', roles: ['operator'] }],
        })
      ).statusCode,
    ).toBe(422);
    expect((await putSetting('leave_types', TYPES)).statusCode).toBe(200);
    expect((await putSetting('approval_steps', TWO_STEPS, 'head')).statusCode).toBe(200);
    const h = await home('operator');
    expect(h.types.map((t) => t.code)).toEqual(['casual', 'unpaid']);
    expect(h.steps.map((s) => s.key)).toEqual(['check', 'approve']);
    expect(h.balance[0]).toMatchObject({ typeCode: 'casual', allowed: 7, taken: 0, left: 7 });
  });
});

describe('asking and signing', () => {
  let long: LeaveRequest;

  it('files a request for oneself and tells the first step', async () => {
    const res = await file('operator', {
      typeCode: 'casual',
      from: '2031-05-04',
      to: '2031-05-06',
      reason: 'Family wedding',
    });
    expect(res.statusCode).toBe(201);
    long = res.json();
    expect(long).toMatchObject({
      personId: personOf.operator,
      days: 3,
      status: 'waiting',
      waitingOn: 'Checked by',
      canSign: false,
      canCancel: true,
      reason: 'Family wedding',
    });
    const told = await f.admin.query(
      `SELECT person_id FROM notification WHERE tenant_id = $1 AND kind = 'leave.waiting'`,
      [A],
    );
    expect(told.rows.map((r) => r.person_id)).toContain(personOf.supervisor);
    expect(told.rows.map((r) => r.person_id)).not.toContain(personOf.operator);
  });

  it('refuses overlapping days, a half day over two days, an unknown type and a shared phone', async () => {
    const base = { typeCode: 'casual', from: '2031-05-06', to: '2031-05-07' };
    expect((await file('operator', base)).statusCode).toBe(409);
    expect(
      (await file('operator', { ...base, from: '2031-06-01', to: '2031-06-02', halfDay: true }))
        .statusCode,
    ).toBe(422);
    expect(
      (await file('operator', { ...base, from: '2031-06-01', to: '2031-06-01', typeCode: 'sick' }))
        .statusCode,
    ).toBe(422);
    expect((await file('shared-head', { ...base, from: '2031-06-01' })).statusCode).toBe(403);
  });

  it('gives a shared floor phone no requests at all: it changes person with no PIN', async () => {
    expect((await f.call('GET', P, f.tokens['board']!)).statusCode).toBe(403);
    const token = f.tokens['shared-head']!;
    expect((await f.call('GET', P, token)).statusCode).toBe(403);
    expect((await f.call('GET', `${P}/team?from=2031-05-01&to=2031-05-31`, token)).statusCode).toBe(
      403,
    );
    expect(
      (await f.call('POST', `${P}/${long.id}/sign`, token, { decision: 'approved' })).statusCode,
    ).toBe(403);
    expect((await f.call('POST', `${P}/${long.id}/cancel`, token)).statusCode).toBe(403);
  });

  it('shows the request to the supervisor to sign, and the next step only after', async () => {
    expect((await home('supervisor')).toSign.map((r) => r.id)).toContain(long.id);
    expect((await home('head')).toSign.map((r) => r.id)).not.toContain(long.id);
    expect((await signAs('head', long.id, 'approved')).statusCode).toBe(403);
    const checked = await signAs('supervisor', long.id, 'approved', 'Cover arranged');
    expect(checked.statusCode).toBe(200);
    expect(checked.json()).toMatchObject({ status: 'waiting', waitingOn: 'Approved by' });
    expect((await home('head')).toSign.map((r) => r.id)).toContain(long.id);
    const done = await signAs('head', long.id, 'approved');
    expect(done.json().status).toBe('approved');
    expect(done.json().signoffs.map((s: { stepLabel: string }) => s.stepLabel)).toEqual([
      'Checked by',
      'Approved by',
    ]);
    const mine = await home('operator');
    expect(mine.mine.find((r) => r.id === long.id)?.status).toBe('approved');
  });

  it('needs only the first step when the request is not over the size limit', async () => {
    const res = await file('operator', {
      typeCode: 'unpaid',
      from: '2031-07-01',
      to: '2031-07-01',
      halfDay: true,
    });
    const id = res.json().id as string;
    expect((await signAs('supervisor', id, 'approved')).json().status).toBe('approved');
  });

  it('a refusal ends the request and frees its days', async () => {
    const res = await file('technician', {
      typeCode: 'casual',
      from: '2031-08-10',
      to: '2031-08-10',
    });
    const id = res.json().id as string;
    expect((await signAs('supervisor', id, 'refused', 'Shutdown week')).json().status).toBe(
      'refused',
    );
    expect((await signAs('supervisor', id, 'approved')).statusCode).toBe(409);
    expect(
      (await file('technician', { typeCode: 'casual', from: '2031-08-10', to: '2031-08-10' }))
        .statusCode,
    ).toBe(201);
  });

  it('nobody signs their own request', async () => {
    const res = await file('supervisor', {
      typeCode: 'casual',
      from: '2031-09-01',
      to: '2031-09-01',
    });
    expect((await signAs('supervisor', res.json().id, 'approved')).statusCode).toBe(403);
  });

  it('a request whose next step was taken out of Settings waits on the last step, and a head signs it', async () => {
    const res = await file('operator', {
      typeCode: 'casual',
      from: '2031-12-07',
      to: '2031-12-09',
    });
    const id = res.json().id as string;
    expect((await signAs('supervisor', id, 'approved')).json()).toMatchObject({
      status: 'waiting',
      waitingOn: 'Approved by',
    });
    // The company drops the head step while the request waits on it.
    expect((await putSetting('approval_steps', { leave: [TWO_STEPS.leave[0]] })).statusCode).toBe(
      200,
    );
    try {
      const mine = (await home('operator')).mine.find((r) => r.id === id);
      expect(mine).toMatchObject({ status: 'waiting', waitingOn: 'Checked by' });
      expect((await home('head')).toSign.map((r) => r.id)).toContain(id);
      expect((await signAs('supervisor', id, 'approved')).statusCode).toBe(403);
      expect((await signAs('head', id, 'approved')).json().status).toBe('approved');
    } finally {
      await putSetting('approval_steps', TWO_STEPS);
    }
  });
});

describe('filing for others, taking back and privacy', () => {
  it('lets a supervisor file for a worker, not an operator for someone else', async () => {
    expect(
      (
        await file('operator', {
          personId: personOf.technician,
          typeCode: 'casual',
          from: '2031-10-01',
          to: '2031-10-01',
        })
      ).statusCode,
    ).toBe(403);
    const res = await file('supervisor', {
      personId: personOf.technician,
      typeCode: 'unpaid',
      from: '2031-10-01',
      to: '2031-10-01',
      reason: 'Hospital visit',
    });
    expect(res.statusCode).toBe(201);
    expect(res.json().canSign).toBe(false);
    // Asking for a worker is the supervisor's check: one day needs no second step, so it is approved at once.
    expect(res.json()).toMatchObject({ status: 'approved', waitingOn: null });
    expect(res.json().signoffs.map((s: { stepLabel: string }) => s.stepLabel)).toEqual([
      'Checked by',
    ]);
    expect((await home('supervisor')).people.length).toBeGreaterThan(0);
    expect((await home('operator')).people).toEqual([]);
  });

  it('keeps the reason from people who may not sign, and the away list carries none', async () => {
    const away = await f.call('GET', `${P}/team?from=2031-10-01&to=2031-10-01`, f.tokens.head!);
    expect(away.statusCode).toBe(200);
    expect(JSON.stringify(away.json())).not.toContain('Hospital');
    expect(
      (await f.call('GET', `${P}/team?from=2031-10-01&to=2031-10-01`, f.tokens.operator!))
        .statusCode,
    ).toBe(403);
  });

  it('takes back a waiting request, and refuses it for a stranger', async () => {
    const res = await file('operator', {
      typeCode: 'unpaid',
      from: '2031-11-02',
      to: '2031-11-03',
    });
    const id = res.json().id as string;
    expect((await f.call('POST', `${P}/${id}/cancel`, f.tokens.technician!)).statusCode).toBe(404);
    const back = await f.call('POST', `${P}/${id}/cancel`, f.tokens.operator!);
    expect(back.json().status).toBe('cancelled');
  });

  it('does not take back approved leave that has started', async () => {
    const res = await file('technician', {
      typeCode: 'unpaid',
      from: '2026-01-05',
      to: '2026-01-05',
    });
    const id = res.json().id as string;
    await signAs('supervisor', id, 'approved');
    expect((await f.call('POST', `${P}/${id}/cancel`, f.tokens.technician!)).statusCode).toBe(409);
  });
});

describe('scheduling sees approved leave', () => {
  it('marks the person away on those days for PM dates, and waiting leave does not', async () => {
    const rows = await withTenant(f.admin, A, (tx) =>
      rosterAvailability(tx, A, {
        from: '2031-05-04',
        to: '2031-05-07',
        personIds: [personOf.operator!],
      }),
    );
    expect(rows.filter((r) => r.reason === 'leave').map((r) => r.day)).toEqual([
      '2031-05-04',
      '2031-05-05',
      '2031-05-06',
    ]);
    expect(rows.every((r) => !r.available)).toBe(true);
    const away = await withTenant(f.admin, A, (tx) =>
      onLeave(tx, A, [personOf.operator!, personOf.supervisor!], '2031-05-05'),
    );
    expect([...away]).toEqual([personOf.operator]);
    const waiting = await withTenant(f.admin, A, (tx) =>
      onLeave(tx, A, [personOf.supervisor!], '2031-09-01'),
    );
    expect(waiting.size).toBe(0);
  });
});
