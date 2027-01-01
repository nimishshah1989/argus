import { execFile } from 'node:child_process';
import { pgvectorContainer } from './pg-container.js';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { Client } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

/**
 * Migration 0035 (ADR 0100) as the app role uses it: nobody can be written onto two positions in one shift unless
 * they agreed to two machines, and a locked plan stays as it was locked.
 */
const execFileAsync = promisify(execFile);
const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const SEED = readFileSync(new URL('./seed.sql', import.meta.url), 'utf8');
const DOWN = readFileSync(
  new URL('../migrations/down/0035_roster_rules.down.sql', import.meta.url),
  'utf8',
);
const A = '10000000-0000-0000-0000-000000000001';
const ASHA = '10000000-0000-0000-0000-000000000002';
const OWNER_PASSWORD = 'roster-owner-password';
const DOUBLE = /already stands on another position/;

let container: StartedPostgreSqlContainer;
let db: Client;
let ownerUrl: string;
let adminUrl: string;
let positions: { near: string; nearToo: string; third: string; far: string };
let person: string;

const q = (sql: string, params: unknown[] = [], on: Client = db) =>
  on.query(sql.replaceAll(':tenant', "current_setting('app.tenant_id')::uuid"), params);
const one = async (sql: string, params: unknown[] = []): Promise<string> =>
  (await q(sql, params)).rows[0].id as string;
const place = (position: string, shift: string, hours: number | null = null, on: Client = db) =>
  q(
    'INSERT INTO placement (tenant_id, position_id, shift_code, person_id, hours) VALUES (:tenant, $1, $2, $3, $4)',
    [position, shift, person, hours],
    on,
  );
const agree = (two: boolean | null, long: boolean | null = null) =>
  q('UPDATE person SET two_machines = $2, two_machines_long = $3 WHERE id = $1', [
    person,
    two,
    long,
  ]);
const position = (cell: string, label: string) =>
  one(
    `INSERT INTO position (tenant_id, kind, cell, label, category) VALUES (:tenant, 'support', $1, $2, 'finishing')
     RETURNING id`,
    [cell, label],
  );
const appClient = async (): Promise<Client> => {
  const client = new Client({ connectionString: ownerUrl });
  await client.connect();
  await client.query('SET ROLE app_user');
  await client.query("SELECT set_config('app.tenant_id', $1, false)", [A]);
  return client;
};
const runMigration = () =>
  execFileAsync('pnpm', ['tsx', 'scripts/migrate.ts'], {
    cwd: ROOT,
    env: { ...process.env, MIGRATION_DATABASE_URL: ownerUrl, MIGRATION_ADOPT_THROUGH: '' },
    maxBuffer: 1024 * 1024,
  });

beforeAll(async () => {
  container = await pgvectorContainer().start();
  const admin = new Client({ connectionString: container.getConnectionUri() });
  await admin.connect();
  await admin.query(
    `CREATE ROLE roster_owner LOGIN CREATEDB CREATEROLE PASSWORD '${OWNER_PASSWORD}'`,
  );
  await admin.query('CREATE DATABASE roster OWNER roster_owner');
  await admin.end();
  const owner = new URL(container.getConnectionUri());
  owner.username = 'roster_owner';
  owner.password = OWNER_PASSWORD;
  owner.pathname = '/roster';
  ownerUrl = owner.toString();
  const adminDb = new URL(container.getConnectionUri());
  adminDb.pathname = '/roster';
  adminUrl = adminDb.toString();
  await runMigration();
  const seed = new Client({ connectionString: adminUrl });
  await seed.connect();
  await seed.query(SEED);
  await seed.end();
  db = await appClient();
  positions = {
    near: await position('7', 'Deburring 1'),
    nearToo: await position('7', 'Deburring 2'),
    third: await position('7', 'Deburring 3'),
    far: await position('9', 'Deburring 4'),
  };
}, 180_000);

afterAll(async () => {
  await db?.end();
  await container?.stop();
});

beforeEach(async () => {
  person = await one(
    `INSERT INTO person (tenant_id, name, team) VALUES (:tenant, 'Meera Test', 'production') RETURNING id`,
  );
});

describe('the new columns', () => {
  it('default a position to a production operator post and take only the listed words', async () => {
    const row = await q('SELECT category, team FROM position WHERE label = $1', ['VC-1']);
    expect(row.rows[0]).toEqual({ category: 'operator', team: 'production' });
    await expect(
      q("UPDATE position SET category = 'manager' WHERE id = $1", [positions.near]),
    ).rejects.toThrow(/position_category_check/);
    await expect(
      q("UPDATE position SET team = 'vendor' WHERE id = $1", [positions.near]),
    ).rejects.toThrow(/position_team_check/);
    await q("UPDATE position SET team = 'maintenance' WHERE id = $1", [positions.third]);
  });

  it('take "two machines on a long shift" only from a person who agreed to two machines', async () => {
    await expect(agree(false, true)).rejects.toThrow(/person_two_machines_long_needs_two/);
    await expect(agree(null, true)).rejects.toThrow(/person_two_machines_long_needs_two/);
    await agree(true, true);
  });
});

describe('double booking', () => {
  it('refuses a second position in the same shift', async () => {
    await place(positions.near, '1');
    await expect(place(positions.nearToo, '1')).rejects.toThrow(DOUBLE);
    await expect(place(positions.nearToo, '1')).rejects.toMatchObject({
      code: '23P01',
      constraint: 'placement_no_double_booking',
    });
  });

  it('lets the same person stand in another shift', async () => {
    await place(positions.near, '1');
    await place(positions.nearToo, '2');
  });

  it('allows two positions of one cell to a person who agreed to two machines, never three', async () => {
    await agree(true);
    await place(positions.near, '1');
    await place(positions.nearToo, '1');
    await expect(place(positions.third, '1')).rejects.toThrow(DOUBLE);
  });

  it('refuses two positions in different cells even with that agreement', async () => {
    await agree(true);
    await place(positions.near, '1');
    await expect(place(positions.far, '1')).rejects.toThrow(DOUBLE);
  });

  it('refuses two machines on a long shift unless the person agreed to that too', async () => {
    await agree(true, false);
    await place(positions.near, '1');
    await expect(place(positions.nearToo, '1', 12)).rejects.toThrow(DOUBLE);
    await place(positions.nearToo, '1');
    await expect(
      q('UPDATE placement SET hours = 12 WHERE person_id = $1 AND position_id = $2', [
        person,
        positions.near,
      ]),
    ).rejects.toThrow(DOUBLE);
    await agree(true, true);
    await q('UPDATE placement SET hours = 12 WHERE person_id = $1', [person]);
  });

  it('refuses a move that lands on a shift the person already stands in', async () => {
    await place(positions.near, '1');
    await place(positions.nearToo, '2');
    await expect(
      q("UPDATE placement SET shift_code = '1' WHERE person_id = $1 AND position_id = $2", [
        person,
        positions.nearToo,
      ]),
    ).rejects.toThrow(DOUBLE);
  });

  it('lets only one of two writes at the same moment through', async () => {
    const [first, second] = [await appClient(), await appClient()];
    try {
      await first.query('BEGIN');
      await second.query('BEGIN');
      await place(positions.near, '3', null, first);
      const waiting = place(positions.nearToo, '3', null, second).then(
        () => 'placed',
        (error: Error) => error.message,
      );
      await new Promise((resolve) => setTimeout(resolve, 300));
      await first.query('COMMIT');
      expect(await waiting).toMatch(DOUBLE);
      await second.query('ROLLBACK');
    } finally {
      await first.end();
      await second.end();
    }
    const rows = await q("SELECT 1 FROM placement WHERE person_id = $1 AND shift_code = '3'", [
      person,
    ]);
    expect(rows.rowCount).toBe(1);
  });
});

describe('a locked plan', () => {
  const snapshot = (name: string, from: string | null, to: string | null) =>
    one(
      `INSERT INTO plan_snapshot (tenant_id, name, valid_from, valid_to, taken_by_person_id)
       VALUES (:tenant, $1, $2, $3, $4) RETURNING id`,
      [name, from, to, ASHA],
    );
  const approve = (id: string) =>
    q('UPDATE plan_snapshot SET approved_by_person_id = $2, approved_at = now() WHERE id = $1', [
      id,
      ASHA,
    ]);
  const lock = (id: string) =>
    q('UPDATE plan_snapshot SET locked_by_person_id = $2, locked_at = now() WHERE id = $1', [
      id,
      ASHA,
    ]);
  const unlock = (id: string) =>
    q('UPDATE plan_snapshot SET locked_by_person_id = NULL, locked_at = NULL WHERE id = $1', [id]);

  it('needs both days of its period, in order', async () => {
    await expect(snapshot('Half a period', '2027-01-04', null)).rejects.toThrow(
      /plan_snapshot_period/,
    );
    await expect(snapshot('Backwards', '2027-01-10', '2027-01-04')).rejects.toThrow(
      /plan_snapshot_period/,
    );
  });

  it('must be approved and have a period before it is locked', async () => {
    const open = await snapshot('Week 1 draft', '2027-01-04', '2027-01-10');
    await expect(lock(open)).rejects.toThrow(/plan_snapshot_lock_needs/);
    const undated = await snapshot('No period', null, null);
    await approve(undated);
    await expect(lock(undated)).rejects.toThrow(/plan_snapshot_lock_needs/);
  });

  it('cannot be changed or removed until it is unlocked', async () => {
    const id = await snapshot('Week 2', '2027-01-11', '2027-01-17');
    await approve(id);
    await lock(id);
    await expect(
      q(
        `UPDATE plan_snapshot SET placements = '[]'::jsonb || '[]'::jsonb, name = 'Other' WHERE id = $1`,
        [id],
      ),
    ).rejects.toThrow(/locked plan cannot be changed/);
    await expect(
      q("UPDATE plan_snapshot SET valid_to = '2027-01-18' WHERE id = $1", [id]),
    ).rejects.toThrow(/locked plan cannot be changed/);
    await expect(q('DELETE FROM plan_snapshot WHERE id = $1', [id])).rejects.toThrow(
      /locked plan cannot be removed/,
    );
    // Migration 0036: locked whole. Not its totals, not its approval, and not "unlock and change" in one statement.
    await expect(
      q(`UPDATE plan_snapshot SET summary = '{"coveredPercent": 100}' WHERE id = $1`, [id]),
    ).rejects.toThrow(/locked plan cannot be changed/);
    await expect(
      q('UPDATE plan_snapshot SET approved_at = now() WHERE id = $1', [id]),
    ).rejects.toThrow(/locked plan cannot be changed/);
    await expect(
      q(
        `UPDATE plan_snapshot SET locked_by_person_id = NULL, locked_at = NULL, name = 'Slipped through'
         WHERE id = $1`,
        [id],
      ),
    ).rejects.toThrow(/locked plan cannot be changed/);
    await unlock(id);
    await q("UPDATE plan_snapshot SET name = 'Week 2, reopened' WHERE id = $1", [id]);
    await q('DELETE FROM plan_snapshot WHERE id = $1', [id]);
  });

  it('never shares a day with another locked plan', async () => {
    const first = await snapshot('Week 3', '2027-01-18', '2027-01-24');
    const clash = await snapshot('Week 3 again', '2027-01-24', '2027-01-30');
    const next = await snapshot('Week 4', '2027-01-25', '2027-01-31');
    for (const id of [first, clash, next]) await approve(id);
    await lock(first);
    await expect(lock(clash)).rejects.toMatchObject({ constraint: 'plan_snapshot_locked_overlap' });
    await lock(next);
  });
});

describe('erasure and revert', () => {
  it('clears "two machines on a long shift" when the person is erased', async () => {
    await agree(true, true);
    const admin = new Client({ connectionString: adminUrl });
    await admin.connect();
    try {
      await admin.query(`UPDATE person SET erasure_hash = repeat('a', 64) WHERE id = $1`, [person]);
      const row = await admin.query('SELECT two_machines_long FROM person WHERE id = $1', [person]);
      expect(row.rows[0].two_machines_long).toBeNull();
    } finally {
      await admin.end();
    }
  });

  it('reverts and applies again as the owner, keeping placements and plans', async () => {
    const before = (await q('SELECT count(*)::int AS n FROM placement')).rows[0].n as number;
    const owner = new Client({ connectionString: ownerUrl });
    await owner.connect();
    try {
      await owner.query(DOWN);
      const gone = await owner.query(
        `SELECT count(*)::int AS n FROM information_schema.columns WHERE table_schema = 'public'
         AND (table_name, column_name) IN (('position', 'category'), ('position', 'team'),
           ('person', 'two_machines_long'), ('plan_snapshot', 'locked_at'))`,
      );
      expect(gone.rows[0].n).toBe(0);
    } finally {
      await owner.end();
    }
    await runMigration();
    expect((await q('SELECT count(*)::int AS n FROM placement')).rows[0].n).toBe(before);
    await place(positions.near, '2');
    await expect(place(positions.nearToo, '2')).rejects.toThrow(DOUBLE);
  }, 120_000);
});
