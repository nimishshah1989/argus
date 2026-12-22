import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadPmChecklists, pmChecklistsLines } from '../src/seed/pm-checklists-load.js';
import type { PmToolkit } from '../src/seed/pm-toolkit.js';
import { startTestDb, type TestDb } from './harness.js';

/** `pnpm pm:checklists` puts the plant's form on each machine's own PM plan (ADR 0275). Made-up plant and machines. */

let db: TestDb;
const TENANT = '30000000-0000-0000-0000-000000000098';

const FORM = [
  { id: '1', kind: 'tick' as const, point: 1, label: 'Clean the slide.', section: 'Mechanical' },
  {
    id: '2.bx',
    kind: 'reading' as const,
    point: 2,
    metric: 'bx',
    label: 'Backlash: X',
    unit: 'mm' as const,
    section: 'Measurements',
  },
];
const TOOLKIT: PmToolkit = {
  types: [{ code: 'TT', title: 'Test Turner', items: FORM }],
  machines: [
    { code: 'TT-01', type: 'TT' },
    { code: 'TT-02', type: 'TT' },
    { code: 'TT-99', type: 'TT' },
  ],
};

const checklistOf = async (code: string): Promise<unknown> =>
  (
    await db.admin.query(
      `SELECT p.checklist FROM pm_plan p JOIN machine m ON m.id = p.machine_id
        WHERE p.tenant_id = $1 AND m.code = $2 AND p.active`,
      [TENANT, code],
    )
  ).rows[0]?.checklist;

beforeAll(async () => {
  db = await startTestDb();
  await db.admin.query(
    `INSERT INTO tenant (id, slug, name) VALUES ($1, 'made-up-forms', 'Made-up plant')`,
    [TENANT],
  );
  for (const code of ['TT-01', 'TT-02', 'UT-01']) {
    const machine = await db.admin.query(
      'INSERT INTO machine (tenant_id, code, criticality) VALUES ($1, $2, $3) RETURNING id',
      [TENANT, code, 'B'],
    );
    if (code !== 'TT-02')
      await db.admin.query(
        `INSERT INTO pm_plan (tenant_id, machine_id, title, interval_days) VALUES ($1, $2, 'Made-up PM', 91)`,
        [TENANT, machine.rows[0].id],
      );
  }
}, 180_000);

afterAll(async () => {
  await db?.stop();
});

describe('the plant form on each machine plan (ADR 0275)', () => {
  it('writes nothing on a dry run, and says what it would do', async () => {
    const result = await loadPmChecklists(db.admin, TENANT, TOOLKIT, { apply: false });
    expect(result).toMatchObject({
      updated: 1,
      unchanged: 0,
      unknownMachines: ['TT-99'],
      noPlan: ['TT-02'],
      uncovered: ['UT-01'],
    });
    expect(await checklistOf('TT-01')).toEqual([]);
    expect(pmChecklistsLines(result).at(-1)).toMatch(/DRY RUN/);
    expect(pmChecklistsLines(result)[0]).toBe(
      'form TT (Test Turner): 1 points, 1 readings, 3 machines',
    );
  });

  it('applies once; a second run changes nothing', async () => {
    expect(await loadPmChecklists(db.admin, TENANT, TOOLKIT, { apply: true })).toMatchObject({
      updated: 1,
    });
    expect(await checklistOf('TT-01')).toEqual(FORM);
    expect(await checklistOf('UT-01')).toEqual([]);
    expect(await loadPmChecklists(db.admin, TENANT, TOOLKIT, { apply: true })).toMatchObject({
      updated: 0,
      unchanged: 1,
    });
  });
});
