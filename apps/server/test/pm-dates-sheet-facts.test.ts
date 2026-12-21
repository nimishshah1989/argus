import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mapPmDates, type PmDateRow } from '../src/seed/pm-dates.js';
import { loadPmDates, pmDatesLines } from '../src/seed/pm-dates-load.js';
import { startTestDb, type TestDb } from './harness.js';

/**
 * `pnpm pm:dates` keeps each date's Target date, Machine shift and Routine (ADR 0099), on a date it adds and on one it
 * already holds, whatever that date's state. Made-up plant, machine and days.
 */

let db: TestDb;
const TENANT = '30000000-0000-0000-0000-000000000099';
const TODAY = '2026-12-21';

const row = (planDate: string, facts: Partial<PmDateRow> = {}): PmDateRow => ({
  machine: 'VC-70',
  planDate,
  source: 'plan',
  recordId: `r-${planDate}`,
  doneDate: '',
  ...facts,
});

const load = async (rows: PmDateRow[], replace: boolean) =>
  loadPmDates(db.admin, TENANT, mapPmDates(rows, { today: TODAY, past: 'all' }), {
    apply: true,
    replace: replace ? { today: TODAY } : undefined,
  });

const facts = async (): Promise<string[]> =>
  (
    await db.admin.query(
      `SELECT planned_on::text || ' ' || coalesce(target_on::text, '-') || ' ' || machine_shift || ' ' || routine AS f
         FROM pm_occurrence WHERE tenant_id = $1 ORDER BY planned_on`,
      [TENANT],
    )
  ).rows.map((r) => r.f as string);

beforeAll(async () => {
  db = await startTestDb();
  await db.admin.query(
    `INSERT INTO tenant (id, slug, name) VALUES ($1, 'made-up-facts', 'Made-up plant')`,
    [TENANT],
  );
  await db.admin.query('INSERT INTO machine (tenant_id, code, criticality) VALUES ($1, $2, $3)', [
    TENANT,
    'VC-70',
    'A',
  ]);
}, 180_000);

afterAll(async () => {
  await db?.stop();
});

describe('PM dates keep the sheet facts (ADR 0099)', () => {
  it('stores them on the dates it adds', async () => {
    await load(
      [
        row('2026-08-03', { doneDate: '2026-08-03', machineShift: 'yes' }),
        row('2027-02-10', { targetDate: '2027-02-03' }),
      ],
      false,
    );
    expect(await facts()).toEqual(['2026-08-03 - true false', '2027-02-10 2027-02-03 false false']);
  });

  it('sets them on dates it already holds, a done or locked date included, and says how many', async () => {
    await db.admin.query(
      `UPDATE pm_occurrence SET state = 'locked', confirmed_at = now(), locked_at = now()
        WHERE tenant_id = $1 AND planned_on = '2027-02-10'`,
      [TENANT],
    );
    const result = await load(
      [
        row('2026-08-03', {
          doneDate: '2026-08-03',
          targetDate: '2026-07-30',
          machineShift: 'yes',
        }),
        row('2027-02-10', { targetDate: '2027-02-05', routine: 'yes' }),
      ],
      true,
    );
    expect(await facts()).toEqual([
      '2026-08-03 2026-07-30 true false',
      '2027-02-10 2027-02-05 false true',
    ]);
    expect(result.visitsDetailsSet).toBe(2);
    expect(
      pmDatesLines(result, mapPmDates([], { today: TODAY, past: 'all' })).join('\n'),
    ).toContain('details set 2');
  });

  it('sets nothing on a second run of the same file', async () => {
    const result = await load(
      [
        row('2026-08-03', {
          doneDate: '2026-08-03',
          targetDate: '2026-07-30',
          machineShift: 'yes',
        }),
        row('2027-02-10', { targetDate: '2027-02-05', routine: 'yes' }),
      ],
      true,
    );
    expect(result.visitsDetailsSet).toBe(0);
  });
});
