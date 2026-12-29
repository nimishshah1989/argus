import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mapPmDates, type PmDateRow } from '../src/seed/pm-dates.js';
import { loadPmDates } from '../src/seed/pm-dates-load.js';
import { startTestDb, type TestDb } from './harness.js';

/**
 * ADR 0362: `pnpm pm:dates` titles a machine's plan after the company's own PM form number, and a company without one
 * gets the plain title, never another company's number. A second run finds the plan it made. Made-up plants.
 */

let db: TestDb;
const WITH_NUMBER = '30000000-0000-0000-0000-000000000011';
const WITHOUT = '30000000-0000-0000-0000-000000000012';
const TODAY = '2026-12-21';

const rows = (machine: string): PmDateRow[] => [
  { machine, planDate: '2027-01-10', source: 'plan', recordId: `r-${machine}`, doneDate: '' },
];

const load = (tenant: string, machine: string) =>
  loadPmDates(db.admin, tenant, mapPmDates(rows(machine), { today: TODAY, past: 'all' }), {
    apply: true,
  });

const titles = async (tenant: string): Promise<string[]> =>
  (
    await db.admin.query('SELECT title FROM pm_plan WHERE tenant_id = $1 ORDER BY title', [tenant])
  ).rows.map((r) => r.title as string);

beforeAll(async () => {
  db = await startTestDb();
  // Own codes per company: the test login bypasses row security, so a shared code would find the other's machine.
  for (const [id, slug, code] of [
    [WITH_NUMBER, 'numbered', 'VC-50'],
    [WITHOUT, 'plain', 'VC-51'],
  ] as const) {
    await db.admin.query('INSERT INTO tenant (id, slug, name) VALUES ($1, $2, $2)', [id, slug]);
    await db.admin.query('INSERT INTO machine (tenant_id, code, criticality) VALUES ($1, $2, $3)', [
      id,
      code,
      'A',
    ]);
  }
  await db.admin.query(
    `INSERT INTO setting (tenant_id, key, value) VALUES ($1, 'audit.forms', $2)`,
    [WITH_NUMBER, JSON.stringify({ pm: { formNo: 'QA-PM-02' } })],
  );
}, 120_000);

afterAll(async () => {
  await db?.stop();
});

describe('pm:dates plan title per company', () => {
  it('names the company its own PM form number, and none when it has none', async () => {
    await load(WITH_NUMBER, 'VC-50');
    await load(WITHOUT, 'VC-51');
    expect(await titles(WITH_NUMBER)).toEqual(['Preventive maintenance (QA-PM-02)']);
    expect(await titles(WITHOUT)).toEqual(['Preventive maintenance']);
  });

  it('finds the plan it made on a second run', async () => {
    const again = await load(WITHOUT, 'VC-51');
    expect(again.plansKept).toBe(1);
    expect(again.plansAdded).toBe(0);
    expect(await titles(WITHOUT)).toEqual(['Preventive maintenance']);
  });
});
