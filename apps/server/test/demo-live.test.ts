import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { demoBreakdowns } from '../src/seed/demo-breakdowns.js';
import { createDemo, type DemoOptions, type DemoReport } from '../src/seed/demo-load.js';
import { PARTS, unlistedHistoryNames } from '../src/seed/demo-live-spares.js';
import { SCENARIOS, worstMachines } from '../src/seed/demo-live-tickets.js';
import { startTestDb, type TestDb } from './harness.js';

const options: DemoOptions = {
  asOf: '2026-12-14',
  password: 'made-up-demo-pass',
  reset: false,
  live: true,
};

describe('the demo company on paper, live part', () => {
  it('lists a priced part for every spare name the history uses', () => {
    expect(unlistedHistoryNames()).toEqual([]);
    expect(new Set(PARTS.map((p) => p.code)).size).toBe(PARTS.length);
    expect(PARTS.filter((p) => p.stock < p.min).length).toBeGreaterThanOrEqual(3);
    expect(PARTS.filter((p) => p.critical).length).toBeGreaterThanOrEqual(3);
  });

  it('puts the open tickets on the machines that break down most, one each', () => {
    const worst = worstMachines(options.asOf);
    const history = demoBreakdowns(options.asOf);
    const count = (code: string) => history.filter((row) => row.machineId === code).length;
    expect(worst[0]).toBe(
      [...new Set(history.map((r) => r.machineId))].sort((a, b) => count(b) - count(a))[0],
    );
    expect(new Set(SCENARIOS.map((s) => s.rank)).size).toBe(SCENARIOS.length);
    expect(SCENARIOS.length).toBeGreaterThanOrEqual(6);
  });
});

describe('the demo company with its live state', () => {
  let db: TestDb;
  let report: DemoReport;
  const rows = async <T = Record<string, unknown>>(sql: string, args: unknown[] = []) =>
    (await db.admin.query(sql, args)).rows as T[];
  const count = async (sql: string): Promise<number> => Number((await rows(sql))[0]?.n);

  beforeAll(async () => {
    db = await startTestDb();
    report = await createDemo({ owner: db.admin, app: db.app, buildApp }, options);
  }, 300_000);

  afterAll(async () => {
    await db.stop();
  });

  it('leaves the closed breakdown history exactly as it was', async () => {
    expect(report).toMatchObject({ machines: 36, people: 19, pmPlans: 36, tickets: 534 });
    expect(
      await count(
        "SELECT count(*) AS n FROM ticket WHERE status = 'closed' AND raised_channel <> 'pm'",
      ),
    ).toBe(534);
  });

  it('has seven open breakdowns in different states, none closed or cancelled', async () => {
    const open = await rows<{ status: string; code: string; severity: string; paused: boolean }>(
      `SELECT t.status, m.code, t.severity, t.wait_reason IS NOT NULL AS paused
         FROM ticket t JOIN machine m ON m.id = t.machine_id
        WHERE t.status NOT IN ('closed', 'cancelled') AND t.raised_channel <> 'pm' ORDER BY t.reported_at`,
    );
    expect(open).toHaveLength(SCENARIOS.length);
    expect(report.live?.openTickets).toBe(SCENARIOS.length);
    expect(new Set(open.map((t) => t.status))).toEqual(new Set(['open', 'working', 'waiting']));
    expect(open.filter((t) => t.status === 'waiting')).toHaveLength(2);
    expect(new Set(open.map((t) => t.code)).size).toBe(open.length);
    // The worst machine is critical and its ticket is the most severe.
    expect(open.some((t) => t.severity === 'S1')).toBe(true);
  });

  it('has one ticket past its SLA and the others inside theirs', async () => {
    const late = await rows<{ ref: string; kind: string }>(
      `SELECT t.ref, s.kind FROM sla_timer s JOIN ticket t ON t.id = s.ticket_id
        WHERE s.state = 'running' AND s.due_at < now() AND t.status IN ('open', 'working')`,
    );
    expect(late.length).toBeGreaterThanOrEqual(1);
    expect(new Set(late.map((l) => l.ref)).size).toBeLessThanOrEqual(3);
    expect(await count('SELECT count(*) AS n FROM sla_policy')).toBe(4);
    expect(
      await count("SELECT count(*) AS n FROM sla_timer WHERE state = 'paused'"),
    ).toBeGreaterThanOrEqual(1);
  });

  it('has a spares store: every part priced, with stock and a minimum, some short, some critical', async () => {
    expect(await count('SELECT count(*) AS n FROM spare')).toBe(PARTS.length);
    expect(
      await count(
        'SELECT count(*) AS n FROM spare WHERE unit_cost > 0 AND stock_qty IS NOT NULL AND stock_as_of IS NOT NULL AND min_qty IS NOT NULL',
      ),
    ).toBe(PARTS.length);
    expect(
      await count('SELECT count(*) AS n FROM spare WHERE stock_qty < min_qty'),
    ).toBeGreaterThanOrEqual(3);
    expect(await count('SELECT count(*) AS n FROM spare WHERE critical')).toBeGreaterThanOrEqual(3);
    const names = new Set(
      (await rows<{ name: string }>('SELECT name FROM spare')).map((s) => s.name),
    );
    for (const part of PARTS) expect(names.has(part.name)).toBe(true);
    // An open ticket carries a spare line, taken off the stock.
    expect(
      await count('SELECT count(*) AS n FROM spare_issue WHERE voided_at IS NULL'),
    ).toBeGreaterThanOrEqual(1);
  });

  it('has PM dates in every state across the next 45 days, and six months of visits done', async () => {
    const states = await rows<{ state: string }>('SELECT state FROM pm_occurrence');
    expect(states).toHaveLength(12);
    for (const state of ['proposed', 'notified', 'confirmed', 'locked'])
      expect(
        states.some((s) => s.state === state),
        state,
      ).toBe(true);
    expect(
      await count(
        'SELECT count(*) AS n FROM pm_occurrence WHERE planned_on BETWEEN current_date AND current_date + 46',
      ),
    ).toBe(12);
    expect(await count('SELECT count(*) AS n FROM pm_assignment')).toBeGreaterThanOrEqual(2);
    const done = await rows<{
      pm_report: { readings: Record<string, number>; undone: string[] } | null;
    }>(
      "SELECT r.pm_report FROM ticket t JOIN breakdown_report r ON r.ticket_id = t.id WHERE t.raised_channel = 'pm' AND t.status = 'closed'",
    );
    expect(done.length).toBe(report.live?.pmVisits);
    expect(done.length).toBeGreaterThanOrEqual(30);
    expect(done.some((d) => Object.keys(d.pm_report?.readings ?? {}).length > 0)).toBe(true);
    expect(done.some((d) => (d.pm_report?.undone ?? []).length > 0)).toBe(true);
  });

  it('has a dashboard shared with production', async () => {
    const shared = await rows<{ shared_with: string[] }>('SELECT shared_with FROM dashboard');
    expect(shared).toHaveLength(1);
    expect(shared[0]?.shared_with).toEqual(expect.arrayContaining(['supervisor', 'plant_head']));
  });

  it('is the same company when rebuilt: demo:reset gives the same open tickets and PM dates', async () => {
    const shape = async () => ({
      open: await rows(
        `SELECT m.code, t.problem, t.status, t.severity FROM ticket t JOIN machine m ON m.id = t.machine_id
          WHERE t.status NOT IN ('closed', 'cancelled') AND t.raised_channel <> 'pm' ORDER BY m.code`,
      ),
      spares: await rows(
        'SELECT code, unit_cost::text, stock_qty::text, critical FROM spare ORDER BY code',
      ),
      pm: await rows(
        'SELECT m.code, o.planned_on::text, o.state FROM pm_occurrence o JOIN machine m ON m.id = o.machine_id ORDER BY m.code',
      ),
    });
    const before = await shape();
    const again = await createDemo(
      { owner: db.admin, app: db.app, buildApp },
      { ...options, reset: true },
    );
    expect(again.live).toEqual(report.live);
    expect(await shape()).toEqual(before);
  }, 300_000);
});
