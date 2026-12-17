import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { createDemo, type DemoOptions, type DemoReport } from '../src/seed/demo-load.js';
import { startTestDb, type TestDb } from './harness.js';

/**
 * A fresh demo's PM visits are planned work on the day they were done, never breakdowns on the day the demo was
 * built. Before this, every reset dated all 84 visit reports "today" with no code, so the Breakdown log opened on
 * "84 breakdowns, 253 h lost today" and Action Center said downtime was 1,247% above the weekly average.
 */
const options: DemoOptions = {
  // The demo is built for today on the plant clock, as `pnpm demo:reset` builds it.
  asOf: new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10),
  password: 'made-up-demo-pass',
  reset: false,
  live: true,
};

describe('a fresh demo counts no PM work as a breakdown', () => {
  let db: TestDb;
  let report: DemoReport;
  const rows = async <T = Record<string, unknown>>(sql: string, args: unknown[] = []) =>
    (await db.admin.query(sql, args)).rows as T[];
  const one = async (sql: string, args: unknown[] = []): Promise<number> =>
    Number(Object.values((await rows(sql, args))[0] ?? {})[0] ?? 0);

  beforeAll(async () => {
    db = await startTestDb();
    report = await createDemo({ owner: db.admin, app: db.app, buildApp }, options);
  }, 300_000);

  afterAll(async () => {
    await db.stop();
  });

  it('files every PM visit under the PM code, on the day the visit was done', async () => {
    const visits = await rows<{
      date: string;
      raised: string;
      maint_code: string | null;
      problem: string;
    }>(
      `SELECT r.date::text AS date, (t.reported_at AT TIME ZONE 'Asia/Kolkata')::date::text AS raised, r.maint_code,
              t.problem
         FROM breakdown_report r JOIN ticket t ON t.id = r.ticket_id
        WHERE t.raised_channel = 'pm'`,
    );
    expect(visits.length).toBe(report.live?.pmVisits);
    expect(visits.length).toBeGreaterThanOrEqual(30);
    expect(visits.filter((v) => v.maint_code !== 'PM')).toEqual([]);
    expect(visits.filter((v) => v.date !== v.raised)).toEqual([]);
    // Worded like the plant's own PM run, so the Breakdown log's Planned chip finds them.
    expect(visits.filter((v) => !v.problem.startsWith('PM due: '))).toEqual([]);
    // Six months of visits are spread over the months, not stacked on one day.
    expect(new Set(visits.map((v) => v.date)).size).toBeGreaterThanOrEqual(20);
  });

  it('shows a plausible today: no more breakdown reports or downtime than a normal plant day', async () => {
    const today = options.asOf;
    const breakdownsToday = await one(
      `SELECT count(*) FROM breakdown_report WHERE date = $1 AND maint_code IS DISTINCT FROM 'PM'`,
      [today],
    );
    // The history averages roughly one to two breakdowns a day; the open tickets have no report yet.
    expect(breakdownsToday).toBeLessThanOrEqual(5);
    const pmToday = await one(
      `SELECT count(*) FROM breakdown_report r JOIN ticket t ON t.id = r.ticket_id
        WHERE r.date = $1 AND t.raised_channel = 'pm'`,
      [today],
    );
    // At most a few visits fall on today itself, and they are PM, not breakdowns.
    expect(pmToday).toBeLessThanOrEqual(6);
  });

  it("keeps this week's breakdown downtime near the recent weekly average", async () => {
    const week = (from: number, to: number) =>
      one(
        `SELECT coalesce(sum(downtime_min), 0) FROM breakdown_report
          WHERE maint_code IS DISTINCT FROM 'PM' AND date > $1::date - $2::int AND date <= $1::date - $3::int`,
        [options.asOf, from, to],
      );
    const thisWeek = await week(7, 0);
    let earlier = 0;
    for (let w = 1; w <= 8; w += 1) earlier += await week(7 * (w + 1), 7 * w);
    const average = earlier / 8;
    expect(average).toBeGreaterThan(0);
    // The bug read 1,247% above average; a real week sits well inside three times its average.
    expect(thisWeek).toBeLessThanOrEqual(3 * average);
  });
});
