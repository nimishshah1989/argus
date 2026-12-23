import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parseArgs } from '../../../tools/demo-company.js';
import { demoBreakdowns } from '../src/seed/demo-breakdowns.js';
import { DEMO_SLUG, demoMachines, demoPeople, demoPlant } from '../src/seed/demo-data.js';
import { assertDemoAllowed, createDemo, type DemoOptions } from '../src/seed/demo-load.js';
import { historyByMonth } from '../src/seed/history-load.js';
import { startTestDb, type TestDb } from './harness.js';

const options: DemoOptions = { asOf: '2026-12-14', password: 'made-up-demo-pass', reset: false };

describe('the demo company on paper', () => {
  it('is the same plant every time it is built for the same day', () => {
    expect(demoBreakdowns('2026-12-14')).toEqual(demoBreakdowns('2026-12-14'));
    expect(demoPlant('2026-12-14')).toEqual(demoPlant('2026-12-14'));
  });

  it('holds 36 machines, 19 people and twelve months of breakdowns on known machines and crew', () => {
    const rows = demoBreakdowns('2026-12-14');
    const machines = new Set(demoMachines().map((machine) => machine.code));
    const crew = new Set(demoPeople().people.map((person) => person.name));
    expect(machines.size).toBe(36);
    expect(crew.size).toBe(19);
    expect(rows).toHaveLength(534);
    expect(rows[0]?.date).toBe('14-12-2025');
    expect(rows.at(-1)?.date).toBe('13-12-2026');
    expect(new Set(rows.map((row) => row.date.slice(3))).size).toBe(13);
    for (const row of rows) {
      expect(machines.has(row.machineId)).toBe(true);
      expect(crew.has(row.doneBy)).toBe(true);
      expect(row.responseMin as number).toBeGreaterThan(0);
      expect((row.responseMin as number) + (row.repairMin as number)).toBe(row.downMin);
    }
  });

  it('refuses a real plant environment, a bad day and a short password', () => {
    expect(() => assertDemoAllowed({ APP_ENV: 'staging' }, options)).toThrow('refused on staging');
    expect(() => assertDemoAllowed({ APP_ENV: 'production' }, options)).toThrow(
      'refused on production',
    );
    expect(() => assertDemoAllowed({}, { ...options, asOf: '17 Dec' })).toThrow('--as-of');
    expect(() => assertDemoAllowed({}, { ...options, asOf: '2026-02-30' })).toThrow('--as-of');
    expect(() => assertDemoAllowed({}, { ...options, password: 'short' })).toThrow('DEMO_PASSWORD');
    expect(() => assertDemoAllowed({}, options)).not.toThrow();
  });

  it('reads its two commands', () => {
    expect(parseArgs(['create'])).toEqual({ reset: false, asOf: null, allowRemote: false });
    expect(parseArgs(['reset', '--as-of', '2026-12-17'])).toMatchObject({
      reset: true,
      asOf: '2026-12-17',
    });
    expect(() => parseArgs(['drop'])).toThrow('usage');
  });
});

describe('the demo company in a database of its own', () => {
  let db: TestDb;
  const count = async (sql: string): Promise<number> =>
    Number((await db.admin.query(sql)).rows[0].n);
  const state = async (): Promise<unknown[]> =>
    (
      await db.admin.query(
        `SELECT t.ref, t.status, r.downtime_min, r.response_min, r.repair_min
           FROM ticket t JOIN breakdown_report r ON r.ticket_id = t.id ORDER BY t.ref`,
      )
    ).rows;

  beforeAll(async () => {
    db = await startTestDb();
  }, 180_000);

  afterAll(async () => {
    await db.stop();
  });

  it('demo:create builds the plant, its people, PM plans and every breakdown', async () => {
    const report = await createDemo({ owner: db.admin, app: db.app }, options);
    expect(report).toEqual({
      machines: 36,
      people: 19,
      pmPlans: 36,
      tickets: 534,
      batchStatus: 'done',
    });
    expect(await count('SELECT count(*) AS n FROM tenant')).toBe(1);
    expect(await count('SELECT count(*) AS n FROM machine')).toBe(36);
    // one each, and the floor's shared phone, which belongs to nobody and asks who is using it
    expect(await count('SELECT count(*) AS n FROM login WHERE NOT shared')).toBe(19);
    expect(
      await count(
        "SELECT count(*) AS n FROM login WHERE shared AND person_id IS NULL AND role = 'operator'",
      ),
    ).toBe(1);
    expect(await count('SELECT count(*) AS n FROM pm_plan')).toBe(36);
    expect(await count("SELECT count(*) AS n FROM ticket WHERE status = 'closed'")).toBe(534);
    expect(await count('SELECT count(*) AS n FROM breakdown_report WHERE response_min > 0')).toBe(
      534,
    );
    expect(await count('SELECT count(*) AS n FROM person WHERE pending')).toBe(0);
    // The analytics engine reads them as history: every month of the twelve has breakdowns to show.
    const tenantId = (await db.admin.query('SELECT id FROM tenant')).rows[0].id as string;
    const months = await historyByMonth(db.app, tenantId);
    expect(months.size).toBe(13);
    expect([...months.values()].reduce((sum, n) => sum + n, 0)).toBe(534);
  }, 180_000);

  it('a second demo:create changes nothing; demo:reset rebuilds the same company', async () => {
    const before = await state();
    await expect(createDemo({ owner: db.admin, app: db.app }, options)).rejects.toThrow(
      'already exists',
    );
    expect(await state()).toEqual(before);
    const report = await createDemo({ owner: db.admin, app: db.app }, { ...options, reset: true });
    expect(report.tickets).toBe(534);
    expect(await state()).toEqual(before);
    expect(await count('SELECT count(*) AS n FROM tenant')).toBe(1);
  }, 180_000);

  it('a build that fails after the company is written takes the half-built company away', async () => {
    const unreachable = new Pool({ connectionString: 'postgres://nobody:none@127.0.0.1:1/none' });
    try {
      await expect(
        createDemo({ owner: db.admin, app: unreachable }, { ...options, reset: true }),
      ).rejects.toThrow();
    } finally {
      await unreachable.end();
    }
    expect(await count('SELECT count(*) AS n FROM tenant')).toBe(0);
    expect(await count('SELECT count(*) AS n FROM machine')).toBe(0);
    expect((await createDemo({ owner: db.admin, app: db.app }, options)).tickets).toBe(534);
  }, 180_000);

  it('refuses a database that holds any other company, and leaves both untouched', async () => {
    await db.admin.query(
      "INSERT INTO tenant (slug, name, language, time_zone) VALUES ('other', 'Other', 'en', 'Asia/Kolkata')",
    );
    const before = await state();
    for (const reset of [false, true])
      await expect(
        createDemo({ owner: db.admin, app: db.app }, { ...options, reset }),
      ).rejects.toThrow('holds 1 other company; nothing was changed');
    expect(await state()).toEqual(before);
    expect(await count(`SELECT count(*) AS n FROM tenant WHERE slug = '${DEMO_SLUG}'`)).toBe(1);
  }, 180_000);
});
