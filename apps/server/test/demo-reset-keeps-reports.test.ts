import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DEMO_SLUG } from '../src/seed/demo-data.js';
import { createDemo, type DemoOptions } from '../src/seed/demo-load.js';
import { startTestDb, type TestDb } from './harness.js';

/**
 * ADR 0285, end to end: the nightly demo rebuild deletes the demo company (every row goes by cascade, reports too)
 * and builds it again in the same transaction. Reports from the app not yet sent are read first and written back
 * under the new company, to the same login by name; sent ones go with the old company.
 */
const demo: DemoOptions = {
  asOf: '2026-12-14',
  password: 'made-up-demo-pass',
  reset: false,
  size: { times: 1, days: 30 },
};

let db: TestDb;
const demoId = async (): Promise<string> =>
  (await db.admin.query('SELECT id FROM tenant WHERE slug = $1', [DEMO_SLUG])).rows[0].id;
const loginOf = async (tenantId: string, username: string): Promise<string> =>
  (
    await db.admin.query('SELECT id FROM login WHERE tenant_id = $1 AND username = $2', [
      tenantId,
      username,
    ])
  ).rows[0].id;

beforeAll(async () => {
  db = await startTestDb();
  await createDemo({ owner: db.admin, app: db.app }, demo);
}, 600_000);

afterAll(async () => {
  await db.stop();
});

describe('the nightly demo rebuild', () => {
  it('keeps unsent app reports, under the new company and the same login', async () => {
    const before = await demoId();
    const tarak = await loginOf(before, 'tarak');
    await db.admin.query(
      `INSERT INTO feedback_report (tenant_id, client_key, kind, description, role, reporter_login_id)
        VALUES ($1, 'night-waiting', 'bug', 'The PM list is empty on my phone', 'technician', $2)`,
      [before, tarak],
    );
    await db.admin.query(
      `INSERT INTO feedback_report (tenant_id, client_key, kind, description, role, status, issue_number,
          issue_url, sent_at)
        VALUES ($1, 'night-sent', 'feature', 'Show spares on the machine page', 'technician', 'sent', 7,
          'https://github.com/acme/reports/issues/7', now())`,
      [before],
    );

    await createDemo({ owner: db.admin, app: db.app }, { ...demo, reset: true });

    const after = await demoId();
    expect(after).not.toBe(before);
    const rows = (
      await db.admin.query(
        'SELECT tenant_id, client_key, status, reporter_login_id FROM feedback_report WHERE client_key LIKE $1',
        ['night-%'],
      )
    ).rows;
    expect(rows).toEqual([
      {
        tenant_id: after,
        client_key: 'night-waiting',
        status: 'queued',
        reporter_login_id: await loginOf(after, 'tarak'),
      },
    ]);
  });
});
