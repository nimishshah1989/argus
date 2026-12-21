import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withTenant } from '../src/kernel/index.js';
import { responseRepairRows } from '../src/modules/tickets/index.js';
import { A, M_USED, startFixture, type Fixture } from './plant-settings-fixture.js';

// A breakdown's shift is its first report's (Bhaven's review rows 17 and 19), read for every breakdown in one pass.

let f: Fixture;
beforeAll(async () => {
  f = await startFixture();
}, 180_000);
afterAll(async () => f.stop());

async function breakdown(ref: string, reports: { shift: string; at: string }[]): Promise<string> {
  const id = (
    await f.admin.query(
      `INSERT INTO ticket (tenant_id, ref, kind, status, machine_id, problem, reported_at, severity, response_min, active_min)
       VALUES ($1, $2, 'stopped', 'closed', $3, 'Coolant leak', '2026-12-10T05:00:00Z', 'S3', 12, 40) RETURNING id`,
      [A, ref, M_USED],
    )
  ).rows[0].id as string;
  for (const report of reports)
    await f.admin.query(
      `INSERT INTO breakdown_report (tenant_id, ticket_id, machine_id, date, shift_code, problem, created_at)
       VALUES ($1, $2, $3, '2026-12-10', $4, 'Coolant leak', $5)`,
      [A, id, M_USED, report.shift, report.at],
    );
  return id;
}

describe('response and repair rows', () => {
  it('carry each breakdown’s first report’s shift, and none when it has no report', async () => {
    const two = await breakdown('BD-7001', [
      { shift: 'B', at: '2026-12-10T09:00:00Z' },
      { shift: 'A', at: '2026-12-10T06:00:00Z' },
    ]);
    const none = await breakdown('BD-7002', []);
    const rows = await withTenant(f.db.app, A, (tx) =>
      responseRepairRows(
        tx,
        {
          from: new Date('2026-12-01T00:00:00Z'),
          to: new Date('2026-12-31T00:00:00Z'),
          timeZone: 'Asia/Kolkata',
        },
        [M_USED],
        [],
      ),
    );
    const shift = Object.fromEntries(rows.map((row) => [row.id as string, row.shift]));
    expect(shift[two]).toBe('A');
    expect(shift[none]).toBeNull();
  });
});
