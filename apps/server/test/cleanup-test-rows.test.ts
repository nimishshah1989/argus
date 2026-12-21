import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parseArgs } from '../../../tools/cleanup-test-rows.js';
import { cleanupLines, runCleanup, type CleanupOptions } from '../src/seed/cleanup.js';
import { seedCosmos } from '../src/seed/cosmos.js';
import { startTestDb, type TestDb } from './harness.js';

const discovery = (path: string): string =>
  fileURLToPath(new URL(`../../../fixtures/cosmos-seed/${path}`, import.meta.url));

let db: TestDb;
let tenantId: string;
const options: CleanupOptions = { apply: false, operator: 'tester', stuckAfterHours: 6 };
const one = async <T>(sql: string, args: unknown[] = []): Promise<T> =>
  (await db.admin.query(sql, args)).rows[0] as T;

async function person(name: string, pending = true): Promise<string> {
  const row = await one<{ id: string }>(
    `INSERT INTO person (tenant_id, name, team, pending) VALUES ($1, $2, 'production', $3) RETURNING id`,
    [tenantId, name, pending],
  );
  return row.id;
}

async function batch(hoursAgo: number, importedRows: number): Promise<string> {
  const row = await one<{ id: string }>(
    `INSERT INTO import_batch (tenant_id, source, status, started_at, stats)
     VALUES ($1, 'bhavin', 'running', now() - make_interval(hours => $2), '{"contract":"made-up/v1"}')
     RETURNING id`,
    [tenantId, hoursAgo],
  );
  for (let i = 0; i < importedRows; i += 1)
    await db.admin.query(
      `INSERT INTO import_row (tenant_id, batch_id, row_number, status) VALUES ($1, $2, $3, 'imported')`,
      [tenantId, row.id, i + 1],
    );
  return row.id;
}

const state = async (): Promise<unknown> => ({
  people: (await db.admin.query('SELECT name, active FROM person WHERE pending ORDER BY name'))
    .rows,
  batches: (await db.admin.query('SELECT id, status FROM import_batch ORDER BY id')).rows,
});

let ids: {
  free: string;
  used: string;
  real: string;
  stuck: string;
  withTickets: string;
  fresh: string;
};

beforeAll(async () => {
  db = await startTestDb();
  await seedCosmos(db.admin, {
    exportPath: discovery('source/cosmos-platform-export-2026-10-28.json'),
    livePath: discovery('bhavin-v3/live-config-2026-11-09.json'),
    glossaryPath: discovery('bhavin-v3/glossary-2026-11-09.json'),
  });
  tenantId = (await one<{ id: string }>("SELECT id FROM tenant WHERE slug = 'cosmos'")).id;
  await db.admin.query("SELECT set_config('app.tenant_id', $1, false)", [tenantId]);
  const used = await person('Person 912');
  await db.admin.query(
    `INSERT INTO login (tenant_id, person_id, username, password_hash, role)
     VALUES ($1, $2, 'coded912', '!', 'operator')`,
    [tenantId, used],
  );
  ids = {
    free: await person('Person 911'),
    used,
    real: await person('Tarak P'),
    stuck: await batch(10, 0),
    withTickets: await batch(10, 2),
    fresh: await batch(1, 0),
  };
}, 180_000);

afterAll(async () => {
  await db.stop();
});

describe('cleanup:test-rows', () => {
  it('a dry run lists what it would do and writes nothing', async () => {
    const before = await state();
    const lines = cleanupLines(await runCleanup(db.app, tenantId, options));
    expect(lines).toEqual([
      'coded placeholder people nothing points at: 1 to switch off (Person 911)',
      'coded placeholder people still in use (left alone): 1 (Person 912)',
      `import batches stuck running with no ticket: 1 to close as failed (${ids.stuck.slice(0, 8)})`,
      `import batches stuck running that made tickets (left alone): 1 (${ids.withTickets.slice(0, 8)})`,
      'DRY RUN: nothing was written. Run again with --apply.',
    ]);
    expect(await state()).toEqual(before);
  });

  it('judges no batch while an import is in flight', async () => {
    const importer = await db.admin.connect();
    try {
      await importer.query('BEGIN');
      await importer.query('SELECT pg_advisory_xact_lock(hashtext($1))', [
        `bhavin-import:${tenantId}`,
      ]);
      const result = await runCleanup(db.app, tenantId, options);
      expect(result.batches).toEqual({ failed: [], holdTickets: [], importRunning: true });
      expect(cleanupLines(result)).toContain(
        'an import is running now: no batch was judged or closed; run again when it has finished',
      );
    } finally {
      await importer.query('ROLLBACK');
      importer.release();
    }
  });

  it('apply switches off only the unused coded placeholder and closes only the empty stuck batch, each audited', async () => {
    const result = await runCleanup(db.app, tenantId, { ...options, apply: true });
    expect(cleanupLines(result).at(-1)).toBe('APPLIED: every change is in the audit trail.');
    const active = async (id: string): Promise<boolean> =>
      (await one<{ active: boolean }>('SELECT active FROM person WHERE id = $1', [id])).active;
    const status = async (id: string): Promise<string> =>
      (await one<{ status: string }>('SELECT status FROM import_batch WHERE id = $1', [id])).status;
    expect([await active(ids.free), await active(ids.used), await active(ids.real)]).toEqual([
      false,
      true,
      true,
    ]);
    expect([
      await status(ids.stuck),
      await status(ids.withTickets),
      await status(ids.fresh),
    ]).toEqual(['failed', 'running', 'running']);
    // What the batch already recorded about itself is kept; only the flags are added.
    expect(await one('SELECT stats FROM import_batch WHERE id = $1', [ids.stuck])).toEqual({
      stats: { contract: 'made-up/v1', abandoned: true, operator: 'tester' },
    });
    const audit = (
      await db.admin.query(
        `SELECT action, entity_id, after->>'operator' AS operator FROM audit_log
          WHERE action LIKE 'cleanup.%' ORDER BY action`,
      )
    ).rows;
    expect(audit).toEqual([
      { action: 'cleanup.batch_failed', entity_id: ids.stuck, operator: 'tester' },
      { action: 'cleanup.placeholder_off', entity_id: ids.free, operator: 'tester' },
    ]);
  });

  it('a second apply finds nothing to do', async () => {
    const again = await runCleanup(db.app, tenantId, { ...options, apply: true });
    expect(again.people.off).toEqual([]);
    expect(again.batches.failed).toEqual([]);
    const lines = await one<{ n: number }>(
      "SELECT count(*)::int AS n FROM audit_log WHERE action LIKE 'cleanup.%'",
    );
    expect(lines.n).toBe(2);
  });

  it('keeps a coded placeholder that is held only through a key over tenant and person', async () => {
    const held = await person('Person 913');
    const position = await one<{ id: string }>(
      `INSERT INTO position (tenant_id, kind, cell, label) VALUES ($1, 'support', 'Stores', 'Stores helper') RETURNING id`,
      [tenantId],
    );
    await db.admin.query(
      `INSERT INTO placement (tenant_id, position_id, shift_code, person_id) VALUES ($1, $2, 'A', $3)`,
      [tenantId, position.id, held],
    );
    const result = await runCleanup(db.app, tenantId, { ...options, apply: true });
    expect(result.people.off).toEqual([]);
    expect(result.people.referenced.find((p) => p.id === held)?.references).toEqual({
      'placement.person_id': 1,
    });
    expect(await one('SELECT active FROM person WHERE id = $1', [held])).toEqual({ active: true });
  });

  it('needs a tenant and an operator', () => {
    expect(parseArgs(['--tenant', 'cosmos', '--operator', 'nimish'])).toMatchObject({
      apply: false,
      stuckAfterHours: 6,
    });
    expect(() => parseArgs(['--tenant', 'cosmos'])).toThrow('usage');
    expect(() => parseArgs(['--tenant', 'cosmos', '--operator', 'n', '--delete'])).toThrow('usage');
  });
});
