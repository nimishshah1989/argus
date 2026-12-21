import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readWorkbook } from '../../../tools/answer-key/xlsx.js';
import { seedCosmos } from '../src/seed/cosmos.js';
import { resultLines, runCutover, succeeded } from '../src/seed/cutover-load.js';
import { startTestDb, type TestDb } from './harness.js';
import { writeFixtureWorkbook } from './cutover-fixture.js';

const discovery = (path: string): string =>
  fileURLToPath(new URL(`../../../fixtures/cosmos-seed/${path}`, import.meta.url));

/** The made-up workbook loaded into a seeded Cosmos through the app login, the way the command runs. */
let db: TestDb;
let tenant: { id: string; timeZone: string };
const grids = readWorkbook(writeFixtureWorkbook());

async function count(sql: string): Promise<number> {
  return Number((await db.admin.query(sql)).rows[0].n);
}

beforeAll(async () => {
  db = await startTestDb();
  await seedCosmos(db.admin, {
    exportPath: discovery('source/cosmos-platform-export-2026-10-28.json'),
    livePath: discovery('bhavin-v3/live-config-2026-11-09.json'),
    glossaryPath: discovery('bhavin-v3/glossary-2026-11-09.json'),
  });
  const row = (await db.admin.query("SELECT id, time_zone FROM tenant WHERE slug = 'cosmos'"))
    .rows[0] as { id: string; time_zone: string };
  tenant = { id: row.id, timeZone: row.time_zone };
}, 180_000);

afterAll(async () => {
  await db.stop();
});

describe('cutover import into a seeded plant', () => {
  it('a dry run prints the plan and writes nothing', async () => {
    const before = await count('SELECT count(*) AS n FROM machine');
    const dry = await runCutover(db.app, tenant, grids, { apply: false });
    const lines = resultLines(dry);
    expect(lines).toContain('machines: 9 in the workbook; 7 already held; 2 to add (TC-91, VC-91)');
    expect(lines).toContain(
      'typed breakdown rows: 7 in the workbook; 0 already held; 5 to add; 1 name no machine (bd_fix0006); ' +
        '1 with an unreadable date or shift (bd_fix00012)',
    );
    expect(lines).toContain(
      'phone breakdown rows: 5 rows = 4 tickets; 0 already held; 4 to add; 0 name no machine; ' +
        '0 with an unreadable date or shift',
    );
    expect(lines.at(-1)).toBe('DRY RUN: nothing was written. Run again with --apply to load.');
    expect(await count('SELECT count(*) AS n FROM machine')).toBe(before);
    expect(await count('SELECT count(*) AS n FROM ticket')).toBe(0);
    expect(await count('SELECT count(*) AS n FROM import_batch')).toBe(0);
  });

  it('apply loads the missing rows under his numbers, in two batches', async () => {
    const result = await runCutover(db.app, tenant, grids, { apply: true });
    expect(result.typed).toMatchObject({ status: 'done', imported: 5, errored: 0 });
    expect(result.phone).toMatchObject({ status: 'done', imported: 4, errored: 0 });
    expect(result.typed?.batchId).not.toBe(result.phone?.batchId);
    expect(succeeded(result)).toBe(true);
    expect(resultLines(result).at(-1)).toBe('APPLIED: a second run would add nothing.');
    expect(await count("SELECT count(*) AS n FROM machine WHERE code IN ('TC-91', 'VC-91')")).toBe(
      2,
    );
    expect(await count('SELECT count(*) AS n FROM machine_move')).toBe(2);
    expect(
      await count(
        "SELECT count(*) AS n FROM ticket WHERE ref IN ('BD-0701','BD-0702','BD-0703','BD-0704')",
      ),
    ).toBe(4);
    const report = (
      await db.admin.query(
        `SELECT r.downtime_min, r.response_min, r.repair_min FROM breakdown_report r
           JOIN ticket t ON t.id = r.ticket_id WHERE t.ref = 'BD-0702'`,
      )
    ).rows[0];
    expect(report).toEqual({ downtime_min: 40, response_min: 6, repair_min: 34 });
  });

  it('a second run adds zero', async () => {
    const tickets = await count('SELECT count(*) AS n FROM ticket');
    const batches = await count('SELECT count(*) AS n FROM import_batch');
    const again = await runCutover(db.app, tenant, grids, { apply: true });
    expect(again.plan.machines.add).toEqual([]);
    expect(again.plan.moves.add).toEqual([]);
    expect(again.plan.typed).toMatchObject({ held: 5, add: [] });
    expect(again.plan.phone).toMatchObject({ held: 4, add: [] });
    expect(again.typed).toBeNull();
    expect(again.phone).toBeNull();
    expect(await count('SELECT count(*) AS n FROM ticket')).toBe(tickets);
    expect(await count('SELECT count(*) AS n FROM import_batch')).toBe(batches);
    expect(await count('SELECT count(*) AS n FROM machine_move')).toBe(2);
  });
});
