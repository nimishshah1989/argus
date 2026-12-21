import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedCosmos } from '../src/seed/cosmos.js';
import { loadPmPlans } from '../src/seed/pm-plans-load.js';
import { startTestDb, type TestDb } from './harness.js';

const doc = (path: string) =>
  fileURLToPath(new URL(`../../../fixtures/cosmos-seed/${path}`, import.meta.url));
const paths = {
  exportPath: doc('source/cosmos-platform-export-2026-10-28.json'),
  livePath: doc('bhavin-v3/live-config-2026-11-09.json'),
  glossaryPath: doc('bhavin-v3/glossary-2026-11-09.json'),
};

let db: TestDb;

/** The plans Cosmos holds, counted under its own tenant setting (row security filters even the owner). */
async function planCount(): Promise<number> {
  const client = await db.admin.connect();
  try {
    await client.query('BEGIN');
    const id = (await client.query("SELECT id FROM tenant WHERE slug = 'cosmos'")).rows[0].id;
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [id]);
    const n = Number(
      (await client.query('SELECT count(*) AS n FROM pm_plan WHERE tenant_id = $1', [id])).rows[0]
        .n,
    );
    await client.query('COMMIT');
    return n;
  } finally {
    client.release();
  }
}

async function dropPlans(): Promise<void> {
  const client = await db.admin.connect();
  try {
    await client.query('BEGIN');
    const id = (await client.query("SELECT id FROM tenant WHERE slug = 'cosmos'")).rows[0].id;
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [id]);
    await client.query('DELETE FROM pm_plan');
    await client.query('COMMIT');
  } finally {
    client.release();
  }
}

beforeAll(async () => {
  db = await startTestDb();
  await seedCosmos(db.admin, paths);
  await dropPlans();
}, 180_000);

afterAll(async () => {
  await db.stop();
});

describe('seed:pm-plans', () => {
  it('a dry run counts the plans and writes nothing', async () => {
    const report = await loadPmPlans(db.admin, { dryRun: true });
    expect(report).toMatchObject({ plans: 125, added: 125, kept: 0, unknown: [], dryRun: true });
    expect(await planCount()).toBe(0);
  });

  it("loads the workbook's 125 plans into a customer that has none", async () => {
    const report = await loadPmPlans(db.admin);
    expect(report).toMatchObject({ plans: 125, added: 125, kept: 0, unknown: [] });
    expect(await planCount()).toBe(125);
  });

  it('a second run adds nothing and keeps every plan as it is', async () => {
    const report = await loadPmPlans(db.admin);
    expect(report).toMatchObject({ added: 0, kept: 125, unknown: [] });
    expect(await planCount()).toBe(125);
  });

  it('counts a machine covered by a category plan as planned', async () => {
    const client = await db.admin.connect();
    let machine: { id: string; category: string };
    try {
      await client.query('BEGIN');
      const id = (await client.query("SELECT id FROM tenant WHERE slug = 'cosmos'")).rows[0].id;
      await client.query("SELECT set_config('app.tenant_id', $1, true)", [id]);
      machine = (
        await client.query(
          `SELECT m.id, m.category FROM machine m JOIN pm_plan p ON p.machine_id = m.id
            WHERE m.tenant_id = $1 AND m.category IS NOT NULL LIMIT 1`,
          [id],
        )
      ).rows[0];
      await client.query('DELETE FROM pm_plan WHERE machine_id = $1', [machine.id]);
      await client.query(
        `INSERT INTO pm_plan (tenant_id, category, title, interval_days)
         SELECT $1, $2, 'Category plan', 182`,
        [id, machine.category],
      );
      await client.query('COMMIT');
    } finally {
      client.release();
    }
    const report = await loadPmPlans(db.admin, { dryRun: true });
    expect(report).toMatchObject({ added: 0, kept: 125 });
  });

  it('refuses a customer that does not exist', async () => {
    await expect(loadPmPlans(db.admin, { tenant: 'nobody' })).rejects.toThrow(
      /no customer "nobody"/,
    );
  });
});
