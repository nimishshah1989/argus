// ADR 0095 with ADR 0097: a planned PM date whose checklist has a mandatory point. The date goes to locked, the
// daily run raises its job, a close that leaves the mandatory point undone is refused and the date stays in
// progress, and the complete close makes the date done. The harness is the minimum of `pm-lifecycle.test.ts`.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runPmAdvance } from '../src/modules/pm/index.js';
import { A, M_FREE, startFixture, type Fixture, type Res } from './plant-settings-fixture.js';

const BASE = '/api/v1/pm/occurrences';
const ZONE = 'Asia/Kolkata';

const CHECKLIST = [
  { id: '1', kind: 'tick', point: 1, label: 'Check the lubrication oil level', mandatory: true },
  { id: '2', kind: 'tick', point: 2 },
];

let f: Fixture;
let keyCounter = 0;
let today = '';
let planId = '';

const errorOf = (res: Res) => res.json().error as { code: string; message: string; field?: string };
const act = (id: string, command: string, role: string) =>
  f.call('POST', `${BASE}/${id}/${command}`, f.tokens[role]!, {});
const get = async (id: string) =>
  (await f.call('GET', `${BASE}/${id}`, f.tokens.head!)).json() as Record<string, unknown>;
const advance = () =>
  runPmAdvance(f.db.app, { now: new Date(), boss: null, tenantId: A, allowFakeClock: true });

async function ok(res: Promise<Res>): Promise<Record<string, unknown>> {
  const done = await res;
  expect(done.statusCode, done.body).toBe(200);
  return done.json() as Record<string, unknown>;
}

function ticketPost(url: string, payload: object): Promise<Res> {
  keyCounter += 1;
  return f.app.inject({
    method: 'POST',
    url,
    headers: {
      host: 'plant-a.localhost',
      'content-type': 'application/json',
      authorization: `Bearer ${f.tokens.technician!}`,
      'idempotency-key': `pmlc-${keyCounter}`,
    },
    payload,
  });
}

const pmReport = (undone: string[]) => ({
  kind: 'report',
  at: new Date().toISOString(),
  report: {
    pmReport: { planId, total: 0, undone, readings: {}, comments: null, doneBy: null },
  },
});

beforeAll(async () => {
  f = await startFixture();
  today = new Intl.DateTimeFormat('en-CA', { timeZone: ZONE }).format(new Date());
  planId = (
    await f.admin.query(
      `INSERT INTO pm_plan (tenant_id, machine_id, title, interval_days, last_done_on, checklist)
       VALUES ($1, $2, 'Preventive maintenance', 182, '2026-01-01', $3) RETURNING id`,
      [A, M_FREE, JSON.stringify(CHECKLIST)],
    )
  ).rows[0].id as string;
}, 180_000);

afterAll(async () => f.stop());

describe('a planned PM date whose checklist has a mandatory point', () => {
  let id = '';
  let ticketId = '';

  it('goes to locked and gets its job when a person starts it (ADR 0276)', async () => {
    const created = await ok(
      f.call('POST', BASE, f.tokens.head!, { machineId: M_FREE, plannedOn: today }),
    );
    id = created.id as string;
    expect(created).toMatchObject({ planId, state: 'proposed' });
    // The day is already inside the notice window: the run tells production, who confirms.
    expect(await advance()).toMatchObject({ notified: 1, due: 0 });
    // The maintenance head may confirm a date too (Bhaven PM12, ADR 0276 rule 7).
    expect(await ok(act(id, 'confirm', 'head'))).toMatchObject({ state: 'confirmed' });
    expect(await ok(act(id, 'lock', 'head'))).toMatchObject({ state: 'locked', stage: 'locked' });

    // The day has come: the run raises no job; the head starts it.
    expect(await advance()).toMatchObject({ due: 0 });
    await ok(act(id, 'start', 'head'));
    const row = await get(id);
    expect(row).toMatchObject({ state: 'locked', stage: 'in_progress' });
    ticketId = (row.ticket as { id: string }).id;
    const started = await ticketPost(`/api/v1/tickets/${ticketId}/start`, {});
    expect(started.statusCode, started.body).toBe(200);
  });

  it('stays in progress when the close leaves the mandatory point undone', async () => {
    const refused = await ticketPost(`/api/v1/tickets/${ticketId}/close`, pmReport(['1']));
    expect(refused.statusCode, refused.body).toBe(422);
    expect(errorOf(refused)).toMatchObject({ code: 'validation', field: 'undone' });
    expect(errorOf(refused).message).toContain('Point 1: Check the lubrication oil level');

    // Marking it done without the report is refused the same way.
    const markDone = await ticketPost(`/api/v1/tickets/${ticketId}/close`, { kind: 'done' });
    expect(markDone.statusCode, markDone.body).toBe(422);

    const row = await get(id);
    expect(row).toMatchObject({ state: 'locked', stage: 'in_progress', doneOn: null });
    expect(row.ticket).toMatchObject({ id: ticketId, status: 'working' });
    const plan = await f.admin.query(
      'SELECT last_done_on::text AS day FROM pm_plan WHERE id = $1',
      [planId],
    );
    expect(plan.rows[0].day).toBe('2026-01-01');
    expect(await advance()).toMatchObject({ due: 0, missed: 0 });
  });

  it('is done by the complete close', async () => {
    const closed = await ticketPost(`/api/v1/tickets/${ticketId}/close`, pmReport(['2']));
    expect(closed.statusCode, closed.body).toBe(200);
    const closedDay = (
      await f.admin.query(
        `SELECT ((closed_at AT TIME ZONE '${ZONE}')::date)::text AS day FROM ticket WHERE id = $1`,
        [ticketId],
      )
    ).rows[0].day as string;
    const row = await get(id);
    expect(row).toMatchObject({ state: 'done', stage: 'done', doneOn: closedDay });
    expect(row.ticket).toMatchObject({ id: ticketId, status: 'closed' });
    const plan = await f.admin.query(
      'SELECT last_done_on::text AS day FROM pm_plan WHERE id = $1',
      [planId],
    );
    expect(plan.rows[0].day).toBe(closedDay);
  });
});
