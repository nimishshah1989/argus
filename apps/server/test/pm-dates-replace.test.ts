import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mapPmDates, type PmDateRow } from '../src/seed/pm-dates.js';
import { loadPmDates, pmDatesLines } from '../src/seed/pm-dates-load.js';
import { startTestDb, type TestDb } from './harness.js';

/**
 * `pnpm pm:dates --replace` (ADR 0249) on a real database: future dates nobody acted on follow the new file; done
 * history, confirmed and locked dates and dates with people stay. Made-up plant, machines and days.
 */

let db: TestDb;
const TENANT = '30000000-0000-0000-0000-000000000001';
const TODAY = '2026-12-21';

const row = (machine: string, planDate: string, doneDate = ''): PmDateRow => ({
  machine,
  planDate,
  source: 'plan',
  recordId: `r-${machine}-${planDate}`,
  doneDate,
});

const load = async (rows: PmDateRow[], options: { apply: boolean; replace: boolean }) =>
  loadPmDates(db.admin, TENANT, mapPmDates(rows, { today: TODAY, past: 'all' }), {
    apply: options.apply,
    replace: options.replace ? { today: TODAY } : undefined,
  });

const dates = async (code: string): Promise<string[]> =>
  (
    await db.admin.query(
      `SELECT o.planned_on::text || ' ' || o.state AS d FROM pm_occurrence o JOIN machine m ON m.id = o.machine_id
        WHERE m.code = $1 ORDER BY o.planned_on`,
      [code],
    )
  ).rows.map((r) => r.d as string);

beforeAll(async () => {
  db = await startTestDb();
  await db.admin.query(
    `INSERT INTO tenant (id, slug, name) VALUES ($1, 'made-up', 'Made-up plant')`,
    [TENANT],
  );
  for (const code of ['VC-50', 'TC-3'])
    await db.admin.query('INSERT INTO machine (tenant_id, code, criticality) VALUES ($1, $2, $3)', [
      TENANT,
      code,
      'A',
    ]);
  await load(
    [
      row('VC-50', '2026-06-01', '2026-06-03'),
      row('VC-50', '2026-11-01'),
      row('VC-50', '2026-12-22'),
      row('VC-50', '2027-01-10'),
      row('VC-50', '2027-02-10'),
      row('TC-3', '2027-01-05'),
      row('TC-3', '2027-03-05'),
    ],
    { apply: true, replace: false },
  );
  // A person acted on two of TC-3's dates: one confirmed, one with somebody planned on it.
  await db.admin.query(
    `UPDATE pm_occurrence SET state = 'confirmed', confirmed_at = now()
      WHERE planned_on = '2027-01-05' AND machine_id = (SELECT id FROM machine WHERE code = 'TC-3')`,
  );
  const person = (
    await db.admin.query(
      "INSERT INTO person (tenant_id, name, team) VALUES ($1, 'Person 9', 'maintenance') RETURNING id",
      [TENANT],
    )
  ).rows[0].id as string;
  await db.admin.query(
    `INSERT INTO pm_assignment (tenant_id, pm_occurrence_id, person_id, role)
     SELECT $1, id, $2, 'primary' FROM pm_occurrence
      WHERE planned_on = '2027-03-05' AND machine_id = (SELECT id FROM machine WHERE code = 'TC-3')`,
    [TENANT, person],
  );
}, 180_000);

afterAll(async () => {
  await db?.stop();
});

const NEW_FILE = [
  row('VC-50', '2026-06-01', '2026-06-03'),
  row('VC-50', '2026-11-01', '2026-11-04'),
  row('VC-50', '2027-01-10'),
  row('VC-50', '2027-06-10'),
  row('TC-3', '2027-04-01'),
];

describe('pm:dates --replace', () => {
  it('dry run prints the diff per machine and writes nothing', async () => {
    const before = [await dates('VC-50'), await dates('TC-3')];
    const result = await load(NEW_FILE, { apply: false, replace: true });
    expect(result.diff).toEqual([
      '  TC-3: added 2027-04-01; kept 2027-01-05 (confirmed, not in file); kept 2027-03-05 (proposed, not in file)',
      '  VC-50: moved 2026-12-22 -> 2027-06-10; removed 2027-02-10',
    ]);
    expect(pmDatesLines(result, mapPmDates(NEW_FILE, { today: TODAY, past: 'all' }))).toContain(
      'replace: moved 1; missed now done 1; restored 0; removed 1; kept (acted on, not in file) 2',
    );
    expect([await dates('VC-50'), await dates('TC-3')]).toEqual(before);
  });

  it('apply moves, adds and cancels only dates nobody acted on, and keeps the done history', async () => {
    await load(NEW_FILE, { apply: true, replace: true });
    expect(await dates('VC-50')).toEqual([
      '2026-06-01 done',
      '2026-11-01 done',
      '2027-01-10 proposed',
      '2027-02-10 cancelled',
      '2027-06-10 proposed',
    ]);
    expect(await dates('TC-3')).toEqual([
      '2027-01-05 confirmed',
      '2027-03-05 proposed',
      '2027-04-01 proposed',
    ]);
  });

  it('a second run with the same file changes nothing', async () => {
    const result = await load(NEW_FILE, { apply: false, replace: true });
    expect(result.diff).toEqual([
      '  TC-3: kept 2027-01-05 (confirmed, not in file); kept 2027-03-05 (proposed, not in file)',
    ]);
    expect(
      result.visitsMoved + result.visitsRemoved + result.visitsAdded + result.visitsNowDone,
    ).toBe(0);
  });
});
