// ADR 0450: plant tasks not tied to a machine, one-off or repeating like a calendar event. A task is a work request
// raised through the `task` channel; a repeating one raises each day's task once, passes over a person on leave, and
// can be changed "this one only" or "this and all future ones". No task ever reaches a figure. Made-up plant and people.
import { withTenant } from '@uptimo/db';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { runTasksRaise, setTaskLeave } from '../src/modules/tickets/index.js';
import { loadEngineData } from '../src/modules/analytics/load.js';
import {
  ticketsForEngine,
  ticketsForInsights,
  ticketsForWorkFlow,
} from '../src/modules/tickets/index.js';
import { A, M_FREE, startFixture, type Fixture, type Res } from './plant-settings-fixture.js';

let f: Fixture;
let keyCounter = 0;
let tech: string;
let head: string;

const DETAIL = {
  category: null,
  checklist: [
    { id: '1', label: 'Floor swept' },
    { id: '2', label: 'Chips bin emptied' },
  ],
  needsPhoto: false,
  needsCheck: false,
  dueTime: '10:00',
};

function post(url: string, token: string, payload: object): Promise<Res> {
  keyCounter += 1;
  return f.app.inject({
    method: 'POST',
    url,
    headers: {
      host: 'plant-a.localhost',
      'content-type': 'application/json',
      authorization: `Bearer ${token}`,
      'idempotency-key': `task-${keyCounter}`,
    },
    payload,
  });
}

/** The plant's today as the server sees it (UTC here: the fixture plant sets no zone). */
async function today(): Promise<string> {
  const row = await f.admin.query(`SELECT (now() AT TIME ZONE 'Asia/Kolkata')::date::text AS d`);
  return row.rows[0].d as string;
}

async function personOf(username: string): Promise<string> {
  return (await f.admin.query('SELECT person_id FROM login WHERE username = $1', [username]))
    .rows[0].person_id as string;
}

async function ticket(id: string) {
  return (
    await f.admin.query(
      `SELECT ref, kind, raised_channel, machine_id, assigned_to_person_id, task_series_id,
              task_expected_on::text AS day, task_detail, status FROM ticket WHERE id = $1`,
      [id],
    )
  ).rows[0];
}

beforeAll(async () => {
  f = await startFixture();
  tech = await personOf('plant-a-technician');
  head = await personOf('plant-a-head');
}, 180_000);
afterAll(async () => {
  await f?.stop();
});
afterEach(() => setTaskLeave());

describe('plant tasks (ADR 0450)', () => {
  it('a supervisor makes a one-off task: a WR- work request on the task channel, with no machine', async () => {
    const day = await today();
    const res = await post('/api/v1/plant-tasks', f.tokens.supervisor!, {
      title: 'Kaizen: label the tool trolley',
      location: 'Tool room',
      detail: DETAIL,
      assigneeId: tech,
      backupId: null,
      startsOn: day,
      repeat: { every: 'none' },
    });
    expect(res.statusCode).toBe(201);
    const body = res.json();
    expect(body.seriesId).toBeNull();
    expect(body.ref).toMatch(/^WR-/);
    const row = await ticket(body.ticketId);
    expect(row).toMatchObject({
      kind: 'general',
      raised_channel: 'task',
      machine_id: null,
      assigned_to_person_id: tech,
      task_series_id: null,
      day,
      status: 'open',
    });
    expect(row.task_detail.checklist).toEqual([
      { id: '1', label: 'Floor swept', ok: null },
      { id: '2', label: 'Chips bin emptied', ok: null },
    ]);
  });

  it('a technician may not make tasks, and a bad repeat is refused', async () => {
    const day = await today();
    const base = {
      title: 'Clean',
      location: null,
      detail: DETAIL,
      assigneeId: null,
      backupId: null,
      startsOn: day,
    };
    expect(
      (
        await post('/api/v1/plant-tasks', f.tokens.technician!, {
          ...base,
          repeat: { every: 'none' },
        })
      ).statusCode,
    ).toBe(403);
    const bad = await post('/api/v1/plant-tasks', f.tokens.supervisor!, {
      ...base,
      repeat: { every: 'week', interval: 1, days: [], ends: { never: true } },
    });
    expect(bad.statusCode).toBe(422);
  });

  it('a daily task raises today at once, and the nightly job adds nothing the same day', async () => {
    const day = await today();
    const res = await post('/api/v1/plant-tasks', f.tokens.supervisor!, {
      title: 'Clean the coolant sump area',
      location: 'Bay 2',
      detail: DETAIL,
      assigneeId: tech,
      backupId: head,
      startsOn: day,
      repeat: { every: 'day', interval: 1, ends: { never: true } },
    });
    expect(res.statusCode).toBe(201);
    const { seriesId, ticketId } = res.json();
    expect(seriesId).toBeTruthy();
    expect((await ticket(ticketId)).task_series_id).toBe(seriesId);
    await runTasksRaise({ pool: f.db.app, now: new Date(), tenantId: A, allowFakeClock: true });
    const n = await f.admin.query(
      'SELECT count(*)::int AS n FROM ticket WHERE task_series_id = $1',
      [seriesId],
    );
    expect(n.rows[0].n).toBe(1);
  });

  it('tomorrow a person on leave is passed over for the backup, and the history says why', async () => {
    const day = await today();
    const res = await post('/api/v1/plant-tasks', f.tokens.supervisor!, {
      title: 'Check the air dryer drain',
      location: null,
      detail: { ...DETAIL, checklist: [] },
      assigneeId: tech,
      backupId: head,
      startsOn: day,
      repeat: { every: 'day', interval: 1, ends: { never: true } },
    });
    const { seriesId } = res.json();
    setTaskLeave(async (_c, _t, ids) => new Set(ids.filter((id) => id === tech)));
    const tomorrow = new Date(Date.now() + 86_400_000);
    await runTasksRaise({ pool: f.db.app, now: tomorrow, tenantId: A, allowFakeClock: true });
    const rows = (
      await f.admin.query(
        `SELECT t.assigned_to_person_id, e.payload FROM ticket t JOIN ticket_event e ON e.ticket_id = t.id AND e.seq = 0
          WHERE t.task_series_id = $1 ORDER BY t.task_expected_on`,
        [seriesId],
      )
    ).rows;
    expect(rows).toHaveLength(2);
    expect(rows[1].assigned_to_person_id).toBe(head);
    expect(rows[1].payload.plantTask.assignedBecause).toBe('backup');
  });

  it('a task with a checklist closes only when every point is answered', async () => {
    const res = await post('/api/v1/plant-tasks', f.tokens.supervisor!, {
      title: '5S round, bay 3',
      location: 'Bay 3',
      detail: DETAIL,
      assigneeId: tech,
      backupId: null,
      startsOn: await today(),
      repeat: { every: 'none' },
    });
    const { ticketId } = res.json();
    expect(
      (await post(`/api/v1/tickets/${ticketId}/start`, f.tokens.technician!, {})).statusCode,
    ).toBe(200);
    const early = await post(`/api/v1/tickets/${ticketId}/close`, f.tokens.technician!, {
      kind: 'done',
    });
    expect(early.statusCode).toBe(422);
    expect(early.json().error.field).toBe('checklist');
    const saved = await f.call(
      'PUT',
      `/api/v1/plant-tasks/${ticketId}/checklist`,
      f.tokens.technician!,
      {
        checks: [
          { id: '1', ok: true },
          { id: '2', ok: false, note: 'Bin full, asked stores' },
        ],
      },
    );
    expect(saved.statusCode).toBe(200);
    expect(saved.json().checklist[1]).toMatchObject({
      ok: false,
      note: 'Bin full, asked stores',
      by: tech,
    });
    const done = await post(`/api/v1/tickets/${ticketId}/close`, f.tokens.technician!, {
      kind: 'done',
    });
    expect(done.statusCode).toBe(200);
    expect((await ticket(ticketId)).status).toBe('closed');
  });

  it('this one only takes a day out and raises it changed; all future ones splits the series', async () => {
    const day = await today();
    const start = new Date(Date.parse(`${day}T00:00:00Z`) + 2 * 86_400_000)
      .toISOString()
      .slice(0, 10);
    const res = await post('/api/v1/plant-tasks', f.tokens.supervisor!, {
      title: 'Tooling: check the insert stock',
      location: 'Tool crib',
      detail: { ...DETAIL, checklist: [] },
      assigneeId: tech,
      backupId: null,
      startsOn: start,
      repeat: { every: 'day', interval: 1, ends: { count: 5 } },
    });
    const { seriesId, ticketId } = res.json();
    expect(ticketId).toBeNull();
    const d2 = new Date(Date.parse(`${start}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
    const one = await f.call(
      'PUT',
      `/api/v1/plant-tasks/series/${seriesId}`,
      f.tokens.supervisor!,
      {
        scope: 'one',
        day: d2,
        assigneeId: head,
      },
    );
    expect(one.statusCode).toBe(200);
    expect((await ticket(one.json().ticketId)).assigned_to_person_id).toBe(head);
    const d3 = new Date(Date.parse(`${start}T00:00:00Z`) + 2 * 86_400_000)
      .toISOString()
      .slice(0, 10);
    const future = await f.call(
      'PUT',
      `/api/v1/plant-tasks/series/${seriesId}`,
      f.tokens.supervisor!,
      {
        scope: 'future',
        day: d3,
        title: 'Tooling: count the insert stock',
      },
    );
    expect(future.statusCode).toBe(200);
    const newId = future.json().seriesId as string;
    expect(newId).not.toBe(seriesId);
    const old = await f.call('GET', `/api/v1/plant-tasks/series/${seriesId}`, f.tokens.supervisor!);
    expect(old.json().stoppedOn).toBe(d3);
    const fresh = await f.call('GET', `/api/v1/plant-tasks/series/${newId}`, f.tokens.supervisor!);
    expect(fresh.json()).toMatchObject({ title: 'Tooling: count the insert stock', startsOn: d3 });
    expect(fresh.json().repeat.ends).toEqual({ count: 3 });
    // The list shows the old series' first day to come, the changed day raised, and the new series' days.
    const to = new Date(Date.parse(`${start}T00:00:00Z`) + 10 * 86_400_000)
      .toISOString()
      .slice(0, 10);
    const list = await f.call(
      'GET',
      `/api/v1/plant-tasks?from=${start}&to=${to}`,
      f.tokens.technician!,
    );
    expect(list.statusCode).toBe(200);
    const mine = list
      .json()
      .items.filter((i: { seriesId: string }) => [seriesId, newId].includes(i.seriesId));
    expect(mine.map((i: { day: string; status: string }) => `${i.day}:${i.status}`)).toEqual([
      `${start}:upcoming`,
      `${d2}:open`,
      `${d3}:upcoming`,
      expect.stringMatching(/:upcoming$/),
      expect.stringMatching(/:upcoming$/),
    ]);
  });

  it('an operator works the task assigned to them, and nothing else', async () => {
    const operator = await personOf('plant-a-operator');
    const mk = async (assigneeId: string) =>
      (
        await post('/api/v1/plant-tasks', f.tokens.supervisor!, {
          title: 'Cleaning: wipe the machine guards',
          location: 'Cell 1',
          detail: { ...DETAIL, checklist: [{ id: '1', label: 'Guards wiped' }] },
          assigneeId,
          backupId: null,
          startsOn: await today(),
          repeat: { every: 'none' },
        })
      ).json().ticketId as string;
    const own = await mk(operator);
    const someoneElse = await mk(tech);
    const op = f.tokens.operator!;
    expect((await post(`/api/v1/tickets/${someoneElse}/start`, op, {})).statusCode).toBe(403);
    expect(
      (
        await f.call('PUT', `/api/v1/plant-tasks/${someoneElse}/checklist`, op, {
          checks: [{ id: '1', ok: true }],
        })
      ).statusCode,
    ).toBe(403);
    expect((await post(`/api/v1/tickets/${own}/start`, op, {})).statusCode).toBe(200);
    expect(
      (await post(`/api/v1/tickets/${own}/pause`, op, { reason: 'spare' })).statusCode,
    ).not.toBe(403);
    await post(`/api/v1/tickets/${own}/resume`, op, {});
    const ticked = await f.call('PUT', `/api/v1/plant-tasks/${own}/checklist`, op, {
      checks: [{ id: '1', ok: true }],
    });
    expect(ticked.statusCode).toBe(200);
    expect(ticked.json().checklist[0].by).toBe(operator);
    const closed = await post(`/api/v1/tickets/${own}/close`, op, { kind: 'done' });
    expect(closed.statusCode).toBe(200);
    // No new rights anywhere else: an operator still cannot start a breakdown or plan a task.
    const bd = await post('/api/v1/tickets', f.tokens.supervisor!, {
      kind: 'stopped',
      machineId: M_FREE,
      problem: 'Hydraulic leak',
      channel: 'desk',
    });
    expect(bd.statusCode).toBe(201);
    const bdId = bd.json().ticket.id as string;
    expect((await post(`/api/v1/tickets/${bdId}/start`, op, {})).statusCode).toBe(403);
    expect(
      (await post(`/api/v1/tickets/${bdId}/close`, op, { kind: 'no_report' })).statusCode,
    ).toBe(403);
    expect(
      (
        await post('/api/v1/plant-tasks', op, {
          title: 'Self-made task',
          location: null,
          detail: DETAIL,
          assigneeId: operator,
          backupId: null,
          startsOn: await today(),
          repeat: { every: 'none' },
        })
      ).statusCode,
    ).toBe(403);
  });

  it('another plant cannot read a series', async () => {
    const res = await post('/api/v1/plant-tasks', f.tokens.supervisor!, {
      title: 'Safety walk',
      location: null,
      detail: { ...DETAIL, checklist: [] },
      assigneeId: null,
      backupId: null,
      startsOn: await today(),
      repeat: { every: 'week', interval: 1, days: [1, 2, 3, 4, 5, 6, 7], ends: { never: true } },
    });
    expect(res.statusCode).toBe(201);
    const seriesId = res.json().seriesId as string;
    expect(seriesId).toMatch(/^[0-9a-f-]{36}$/);
    const own = await f.call('GET', `/api/v1/plant-tasks/series/${seriesId}`, f.tokens.supervisor!);
    expect(own.statusCode).toBe(200);
    const other = await f.call(
      'GET',
      `/api/v1/plant-tasks/series/${seriesId}`,
      f.tokens['b-admin']!,
    );
    expect(other.statusCode).toBe(404);
  });

  it('only a planner cancels a task: the technician doing it may not, and sees no Acknowledge', async () => {
    const res = await post('/api/v1/plant-tasks', f.tokens.supervisor!, {
      title: 'Tooling: sort the insert drawer',
      location: 'Tool room',
      detail: { ...DETAIL, checklist: [] },
      assigneeId: tech,
      backupId: null,
      startsOn: await today(),
      repeat: { every: 'none' },
    });
    expect(res.statusCode).toBe(201);
    const id = res.json().ticketId as string;
    const seen = await f.call('GET', `/api/v1/tickets/${id}`, f.tokens.technician!);
    expect(seen.statusCode).toBe(200);
    expect(seen.json().ticket.canAcknowledge).toBe(false);
    const byTech = await post(`/api/v1/tickets/${id}/cancel`, f.tokens.technician!, {
      reason: 'Not needed',
    });
    expect(byTech.statusCode).toBe(403);
    expect((await ticket(id)).status).toBe('open');
    const bySupervisor = await post(`/api/v1/tickets/${id}/cancel`, f.tokens.supervisor!, {
      reason: 'Not needed',
    });
    expect(bySupervisor.statusCode).toBe(200);
    expect((await ticket(id)).status).toBe('cancelled');
  });

  it('no task reaches the analytics engine, the insights or Work Flow', async () => {
    const reads = await withTenant(f.db.app, A, async (tx) => ({
      engine: await ticketsForEngine(tx),
      insights: await ticketsForInsights(tx),
      flow: await ticketsForWorkFlow(
        tx,
        new Date(Date.now() - 30 * 86_400_000),
        new Date(Date.now() + 86_400_000),
      ),
      data: await loadEngineData(tx, A),
    }));
    const tasks = (
      await f.admin.query(
        "SELECT id FROM ticket WHERE tenant_id = $1 AND raised_channel = 'task'",
        [A],
      )
    ).rows.map((r) => r.id as string);
    expect(tasks.length).toBeGreaterThan(3);
    for (const rows of [reads.engine, reads.insights, reads.flow]) {
      expect(rows.filter((r) => tasks.includes(r.id as string))).toEqual([]);
    }
    expect(
      [...reads.data.tickets, ...reads.data.tasks].filter((t) => tasks.includes(t.id)),
    ).toEqual([]);
  });
});
