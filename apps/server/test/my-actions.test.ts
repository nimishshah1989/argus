import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { actionCenterBoardSchema, myActionsReplySchema } from '@uptimo/shared';
import { withTenant } from '../src/kernel/index.js';
import { plantToday } from '../src/modules/plant/index.js';
import { A, M_USED, startFixture, type Fixture } from './plant-settings-fixture.js';

/**
 * The assignment loop (ADR 0111). A supervisor acknowledges an Action Center item with an owner; the owner sees it in
 * their own list, answers "not done" with a note, then "done", and the item is resolved on the Action Center itself.
 * Plant A: four breakdowns on VC-02 today raise the one frequency nudge the test assigns.
 */
const KEY = `freq|${M_USED}`;
const MINE = '/api/v1/my/actions';
const OWNER = 'plant-a technician';

let f: Fixture;
let today: string;

const assign = (body: object, token = f.tokens.supervisor!) =>
  f.call('PUT', `/api/v1/analytics/action-center/nudges/${encodeURIComponent(KEY)}`, token, {
    status: 'ack',
    ...body,
  });
const reopen = () =>
  f.call(
    'DELETE',
    `/api/v1/analytics/action-center/nudges/${encodeURIComponent(KEY)}`,
    f.tokens.supervisor!,
  );
const answer = (body: object, token = f.tokens.technician!) =>
  f.call('PUT', `${MINE}/${encodeURIComponent(KEY)}`, token, body);

async function mine(token = f.tokens.technician!) {
  const res = await f.call('GET', MINE, token);
  expect(res.statusCode).toBe(200);
  return myActionsReplySchema.parse(res.json()).actions;
}

async function onBoard() {
  const res = await f.call('GET', '/api/v1/analytics/action-center', f.tokens.head!);
  const nudge = actionCenterBoardSchema.parse(res.json()).nudges.find((n) => n.key === KEY);
  expect(nudge).toBeDefined();
  return nudge!;
}

beforeAll(async () => {
  f = await startFixture();
  today = await withTenant(f.db.app, A, (tx) => plantToday(tx, A));
  for (let index = 0; index < 4; index += 1) {
    const ticket = (
      await f.admin.query(
        `INSERT INTO ticket (tenant_id, ref, kind, status, machine_id, problem, reported_at, closed_at, severity, downtime_min)
         VALUES ($1, $2, 'stopped', 'closed', $3, 'Breakdown', $4, $4, 'S3', 15) RETURNING id`,
        [A, `BD-90${index}`, M_USED, `${today}T08:00:00+05:30`],
      )
    ).rows[0].id as string;
    await f.admin.query(
      `INSERT INTO breakdown_report (tenant_id, ticket_id, machine_id, date, shift_code, problem, downtime_min, maint_code)
       VALUES ($1, $2, $3, $4, 'DAY', 'Breakdown', 15, 'BRG')`,
      [A, ticket, M_USED, today],
    );
  }
}, 180_000);

afterAll(async () => f.stop());

describe('an Action Center item assigned to a person', () => {
  it("is in nobody's list until it has an owner", async () => {
    expect((await onBoard()).status).toBe('open');
    expect(await mine()).toEqual([]);
    expect((await assign({ note: 'no owner yet' })).statusCode).toBe(200);
    expect(await mine()).toEqual([]);
    await reopen();
  });

  it("lands in the assignee's list, with its due date and note, and in no one else's", async () => {
    const res = await assign({ owner: OWNER, due: today, note: 'Check the bearing' });
    expect(res.statusCode).toBe(200);
    const list = await mine();
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ key: KEY, due: today, note: 'Check the bearing' });
    expect(list[0]!.title).toContain('VC-02');
    expect(await mine(f.tokens.operator!)).toEqual([]);
    expect(await mine(f.tokens.supervisor!)).toEqual([]);
    expect(await mine(f.tokens.board!)).toEqual([]);
  });

  it('refuses an answer from anyone but the owner, and an answer with no done or not done', async () => {
    expect((await answer({ done: true }, f.tokens.operator!)).statusCode).toBe(404);
    expect((await answer({ done: true }, f.tokens.head!)).statusCode).toBe(404);
    expect((await answer({ note: 'x' })).statusCode).toBe(422);
    expect((await answer({ done: true, extra: 1 })).statusCode).toBe(422);
    expect((await onBoard()).status).toBe('ack');
  });

  it('keeps the item when the owner says not done, with their note', async () => {
    const res = await answer({ done: false, note: 'Bearing on order, back Friday' });
    expect(res.statusCode).toBe(200);
    expect(myActionsReplySchema.parse(res.json()).actions[0]).toMatchObject({
      key: KEY,
      note: 'Bearing on order, back Friday',
      due: today,
    });
    const nudge = await onBoard();
    expect(nudge.status).toBe('ack');
    expect(nudge.ack).toMatchObject({
      owner: OWNER,
      due: today,
      note: 'Bearing on order, back Friday',
    });
  });

  it('closes the Action Center item when the owner closes it from their list', async () => {
    const res = await answer({ done: true, note: 'Bearing changed' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ actions: [] });
    expect(await mine()).toEqual([]);
    const nudge = await onBoard();
    expect(nudge.status).toBe('resolved');
    expect(nudge.ack).toMatchObject({ status: 'done', owner: OWNER, note: 'Bearing changed' });
    // answered once: it is no longer theirs to answer
    expect((await answer({ done: true })).statusCode).toBe(404);
  });

  it("writes one audit line per answer, under the owner's own login", async () => {
    const lines = (
      await f.admin.query(
        `SELECT a.action, l.username FROM audit_log a JOIN login l ON l.id = a.login_id
          WHERE a.entity = 'setting' AND a.action IN ('nudge.owner_note', 'nudge.resolve') ORDER BY a.at`,
      )
    ).rows;
    expect(lines).toEqual([
      { action: 'nudge.owner_note', username: 'plant-a-technician' },
      { action: 'nudge.resolve', username: 'plant-a-technician' },
    ]);
  });

  it('finds the owner whatever the case or spacing the name was typed in', async () => {
    await reopen();
    await assign({ owner: '  Plant-A Technician ' });
    expect(await mine()).toHaveLength(1);
    await reopen();
  });

  it('asks for a sign-in', async () => {
    expect((await f.app.inject({ method: 'GET', url: MINE })).statusCode).toBe(401);
  });
});
