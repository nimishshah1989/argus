import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { insertPmPlans } from '../src/modules/plant/seed.js';
import { DEMO_TIME_ZONE, demoPlant } from '../src/seed/demo-data.js';
import { createDemo, type DemoOptions } from '../src/seed/demo-load.js';
import { startTestDb, type TestDb } from './harness.js';

const demo: DemoOptions = { asOf: '2026-12-14', password: 'made-up-demo-pass', reset: false };

/**
 * The demo and its trials share every machine code, and the owner login that builds them bypasses row security (it is
 * the database's superuser on the demo server). A lookup by code alone picked whichever company's machine came last
 * (22 Dec: the second trial failed on its PM plans' same-company key). Every lookup names the company.
 */
describe('several trials beside the demo', () => {
  let db: TestDb;
  const idOf = async (slug: string): Promise<string> =>
    (await db.admin.query('SELECT id FROM tenant WHERE slug = $1', [slug])).rows[0].id as string;

  beforeAll(async () => {
    db = await startTestDb();
    await createDemo({ owner: db.admin, app: db.app }, demo);
    await createDemo(
      { owner: db.admin, app: db.app },
      { ...demo, company: { slug: 'later-trial', name: 'Later', lastDay: '2026-12-15' } },
    );
  }, 600_000);

  afterAll(async () => {
    await db.stop();
  });

  it("plans a company's PM on its own machines when another company's same codes were written after them", async () => {
    const demoId = await idOf('demo');
    const client = await db.admin.connect();
    try {
      await client.query('BEGIN');
      await client.query('DELETE FROM pm_plan WHERE tenant_id = $1', [demoId]);
      await insertPmPlans(client, demoId, demoPlant(demo.asOf).pmPlans, DEMO_TIME_ZONE);
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
    const crossed = await db.admin.query(
      'SELECT count(*)::int AS n FROM pm_plan p JOIN machine m ON m.id = p.machine_id WHERE m.tenant_id <> p.tenant_id',
    );
    expect(crossed.rows[0].n).toBe(0);
    const ours = await db.admin.query(
      'SELECT count(*)::int AS n FROM pm_plan WHERE tenant_id = $1',
      [demoId],
    );
    expect(ours.rows[0].n).toBe(36);
  });
});
