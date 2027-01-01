import { execFile } from 'node:child_process';
import { pgvectorContainer } from './pg-container.js';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

/**
 * Migration 0017 (ADR 0082) seen the way the build threads will use it: as `app_user` for every write, and as the
 * non-superuser owner the runner really uses when it applies and reverts the file. The seed has one row per plant in
 * each of the eleven tables, so the isolation test's one-row rule stays true.
 */
const execFileAsync = promisify(execFile);
const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const SEED = readFileSync(new URL('./seed.sql', import.meta.url), 'utf8');
const DOWN = readFileSync(
  new URL('../migrations/down/0017_work_foundation.down.sql', import.meta.url),
  'utf8',
);

// Reverts run newest first: 0060 changed `thread`, so it is reverted before 0017 can be.
const DOWN_0060 = readFileSync(
  new URL('../migrations/down/0060_conversation_files_direct.down.sql', import.meta.url),
  'utf8',
);

const TABLES = [
  'spare',
  'spare_issue',
  'pm_occurrence',
  'pm_assignment',
  'position',
  'placement',
  'plan_snapshot',
  'thread',
  'message',
  'thread_member',
  'dashboard',
] as const;
/** History tables: the app role switches a row off, it never removes it. */
const NO_DELETE = ['spare', 'spare_issue', 'pm_occurrence', 'position', 'thread', 'message'];

const A = '10000000-0000-0000-0000-000000000001';
const B = '20000000-0000-0000-0000-000000000001';
const id = (plant: '1' | '2', n: string) => `${plant}0000000-0000-0000-0000-0000000000${n}`;
const OWNER_PASSWORD = 'work-owner-password';

let container: StartedPostgreSqlContainer;
let db: Client;
let ownerUrl: string;
let adminUrl: string;

const asPlant = (tenant: string) =>
  db.query("SELECT set_config('app.tenant_id', $1, false)", [tenant]);

/** One statement as plant A, with `tenant_id` filled from the session. */
const q = (sql: string, params: unknown[] = []) =>
  db.query(sql.replaceAll(':tenant', "current_setting('app.tenant_id')::uuid"), params);

const count = async (table: string): Promise<number> =>
  (await db.query(`SELECT count(*)::int AS n FROM ${table}`)).rows[0].n as number;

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
    `CREATE ROLE work_owner LOGIN CREATEDB CREATEROLE PASSWORD '${OWNER_PASSWORD}'`,
  );
  await admin.query('CREATE DATABASE work OWNER work_owner');
  await admin.end();
  const owner = new URL(container.getConnectionUri());
  owner.username = 'work_owner';
  owner.password = OWNER_PASSWORD;
  owner.pathname = '/work';
  ownerUrl = owner.toString();
  const adminDb = new URL(container.getConnectionUri());
  adminDb.pathname = '/work';
  adminUrl = adminDb.toString();

  // The runner, as the non-superuser owner: the same path a deployment takes on an empty database.
  await runMigration();
  const seed = new Client({ connectionString: adminUrl });
  await seed.connect();
  await seed.query(SEED);
  await seed.end();

  db = new Client({ connectionString: ownerUrl });
  await db.connect();
  await db.query('SET ROLE app_user');
  await asPlant(A);
}, 180_000);

afterAll(async () => {
  await db?.end();
  await container?.stop();
});

describe('tenancy of the eleven tables', () => {
  it('gives each one tenant_id, forced row security and exactly the tenant and backup policies', async () => {
    const tables = await db.query(
      `SELECT c.relname, c.relrowsecurity AND c.relforcerowsecurity AS forced,
              EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = c.oid AND a.attname = 'tenant_id'
                      AND a.attnotnull) AS has_tenant
       FROM pg_class c WHERE c.relnamespace = 'public'::regnamespace AND c.relname = ANY($1) ORDER BY 1`,
      [TABLES],
    );
    expect(tables.rows).toEqual(
      [...TABLES].sort().map((relname) => ({ relname, forced: true, has_tenant: true })),
    );
    const policies = await db.query(
      `SELECT tablename, array_agg(policyname::text ORDER BY policyname) AS names FROM pg_policies
       WHERE schemaname = 'public' AND tablename = ANY($1) GROUP BY 1 ORDER BY 1`,
      [TABLES],
    );
    for (const row of policies.rows)
      expect(row.names, row.tablename).toEqual(
        ['message', 'thread', 'pm_occurrence'].includes(row.tablename)
          ? ['backup_read', 'router_definer', 'tenant_isolation']
          : ['backup_read', 'tenant_isolation'],
      );
    expect(policies.rows).toHaveLength(TABLES.length);
  });

  it('shows each plant only its own row, and nothing without a plant', async () => {
    for (const [tenant, other] of [
      [A, '2'],
      [B, '1'],
    ] as const) {
      await asPlant(tenant);
      for (const [index, table] of TABLES.entries()) {
        expect(await count(table), `${table} as ${tenant}`).toBe(1);
        const foreign = id(other, (0x30 + index).toString(16));
        expect(
          (await db.query(`SELECT 1 FROM ${table} WHERE id = $1`, [foreign])).rowCount,
          `${table}: the other plant's row`,
        ).toBe(0);
      }
    }
    await db.query('RESET app.tenant_id');
    for (const table of TABLES) expect(await count(table), `${table} unset`).toBe(0);
    await asPlant(A);
  });

  it('refuses a row written for another plant', async () => {
    await expect(
      db.query("INSERT INTO spare (tenant_id, code, name) VALUES ($1, 'X-1', 'Other plant')", [B]),
    ).rejects.toThrow(/row-level security/);
    await expect(
      db.query('UPDATE dashboard SET tenant_id = $1 WHERE id = $2', [B, id('1', '3a')]),
    ).rejects.toThrow(/row-level security/);
  });

  it('refuses every link to a row of another plant', async () => {
    const links: [string, unknown[]][] = [
      [
        'INSERT INTO spare_issue (tenant_id, spare_id, ticket_id, qty) VALUES (:tenant, $1, $2, 1)',
        [id('2', '30'), id('1', '0e')],
      ],
      [
        'INSERT INTO spare_issue (tenant_id, spare_id, ticket_id, qty) VALUES (:tenant, $1, $2, 1)',
        [id('1', '30'), id('2', '0e')],
      ],
      [
        "INSERT INTO pm_occurrence (tenant_id, pm_plan_id, machine_id, planned_on) VALUES (:tenant, $1, $2, '2027-01-05')",
        [id('2', '25'), id('1', '08')],
      ],
      [
        "INSERT INTO pm_occurrence (tenant_id, pm_plan_id, machine_id, planned_on) VALUES (:tenant, $1, $2, '2027-01-05')",
        [id('1', '25'), id('2', '08')],
      ],
      [
        'INSERT INTO pm_assignment (tenant_id, pm_occurrence_id, person_id) VALUES (:tenant, $1, $2)',
        [id('2', '32'), id('1', '02')],
      ],
      [
        "INSERT INTO position (tenant_id, kind, cell, label, machine_id) VALUES (:tenant, 'machine', '1', 'VC-1', $1)",
        [id('2', '08')],
      ],
      [
        "INSERT INTO placement (tenant_id, position_id, shift_code, person_id) VALUES (:tenant, $1, '2', $2)",
        [id('1', '34'), id('2', '02')],
      ],
      [
        "INSERT INTO plan_snapshot (tenant_id, name, taken_by_person_id) VALUES (:tenant, 'Week 51', $1)",
        [id('2', '02')],
      ],
      [
        "INSERT INTO thread (tenant_id, kind, machine_id) VALUES (:tenant, 'machine', $1)",
        [id('2', '08')],
      ],
      [
        "INSERT INTO message (tenant_id, thread_id, seq, author_person_id, body) VALUES (:tenant, $1, 9, $2, 'hello')",
        [id('2', '37'), id('1', '02')],
      ],
      [
        'INSERT INTO thread_member (tenant_id, thread_id, person_id) VALUES (:tenant, $1, $2)',
        [id('1', '37'), id('2', '02')],
      ],
      [
        "INSERT INTO dashboard (tenant_id, name, owner_person_id) VALUES (:tenant, 'Mine', $1)",
        [id('2', '02')],
      ],
      ['UPDATE file SET message_id = $1 WHERE id = $2', [id('2', '38'), id('1', '13')]],
      ['UPDATE spare SET stock_batch_id = $1 WHERE id = $2', [id('2', '16'), id('1', '30')]],
    ];
    for (const [sql, params] of links)
      await expect(q(sql, params), sql).rejects.toThrow(/foreign key/);
  });

  it('lets the app role switch history off but not delete it', async () => {
    for (const table of NO_DELETE)
      await expect(db.query(`DELETE FROM ${table}`), table).rejects.toThrow(/permission denied/);
    for (const table of TABLES.filter((t) => !NO_DELETE.includes(t)))
      expect(
        (
          await db.query(`SELECT has_table_privilege('app_user', $1, 'DELETE') AS ok`, [
            `public.${table}`,
          ])
        ).rows[0].ok,
        table,
      ).toBe(true);
  });
});

describe('spares', () => {
  it('keeps one code and one SAP code per plant, and the stock figure with its date', async () => {
    await expect(
      q("INSERT INTO spare (tenant_id, code, name) VALUES (:tenant, 'SP-0001', 'Again')"),
    ).rejects.toThrow(/spare_tenant_code_unique/);
    await expect(
      q(
        "INSERT INTO spare (tenant_id, code, name, sap_code) VALUES (:tenant, 'SP-0002', 'Belt', '40001234')",
      ),
    ).rejects.toThrow(/spare_tenant_sap_code_unique/);
    await expect(
      q(
        "INSERT INTO spare (tenant_id, code, name, stock_qty) VALUES (:tenant, 'SP-0003', 'Belt', 2)",
      ),
    ).rejects.toThrow(/spare_stock_pair/);
    await q(
      "INSERT INTO spare (tenant_id, code, name, aliases) VALUES (:tenant, 'SP-0004', 'Coolant hose', '{hose,coolent pipe}')",
    );
    const found = await db.query("SELECT code FROM spare WHERE aliases @> ARRAY['coolent pipe']");
    expect(found.rows).toEqual([{ code: 'SP-0004' }]);
    // Spellings are stored trimmed, lower case and once each, however they were typed.
    await db.query(
      'UPDATE spare SET aliases = \'{" Hose ",HOSE,"",Coolent Pipe}\' WHERE code = \'SP-0004\' AND tenant_id = $1',
      [A],
    );
    expect(
      (await db.query("SELECT aliases FROM spare WHERE code = 'SP-0004' AND tenant_id = $1", [A]))
        .rows,
    ).toEqual([{ aliases: ['coolent pipe', 'hose'] }]);
    // A stock batch without a stock figure means nothing.
    await expect(
      db.query('UPDATE spare SET stock_qty = NULL, stock_as_of = NULL WHERE id = $1', [
        id('1', '30'),
      ]),
    ).rejects.toThrow(/spare_stock_batch_needs_stock/);
  });

  it('refuses an issue of nothing, and voids instead of deleting', async () => {
    await expect(
      q(
        'INSERT INTO spare_issue (tenant_id, spare_id, ticket_id, qty) VALUES (:tenant, $1, $2, 0)',
        [id('1', '30'), id('1', '0e')],
      ),
    ).rejects.toThrow(/spare_issue_qty_check/);
    await db.query('UPDATE spare_issue SET voided_at = now() WHERE id = $1', [id('1', '31')]);
    expect(
      (await db.query('SELECT voided_at IS NOT NULL AS voided FROM spare_issue')).rows,
    ).toEqual([{ voided: true }]);
    await db.query('UPDATE spare_issue SET voided_at = NULL WHERE id = $1', [id('1', '31')]);
  });
});

describe('planned PM', () => {
  const state = (to: string, extra = '') =>
    db.query(`UPDATE pm_occurrence SET state = $1 ${extra} WHERE id = $2`, [to, id('1', '32')]);

  it('walks proposed to done only with the facts each state needs', async () => {
    await expect(state('confirmed')).rejects.toThrow(/pm_occurrence_confirmed_shape/);
    await state(
      'confirmed',
      ', confirmed_at = now(), confirmed_by_person_id = $3'.replace('$3', `'${id('1', '02')}'`),
    );
    await expect(state('locked')).rejects.toThrow(/pm_occurrence_locked_shape/);
    await state('locked', ', locked_at = now()');
    await expect(state('done')).rejects.toThrow(/pm_occurrence_done_shape/);
    await state(
      'done',
      ", done_on = '2026-12-20', ticket_id = $3".replace('$3', `'${id('1', '0e')}'`),
    );
    await expect(state('missed')).rejects.toThrow(/pm_occurrence_done_shape/);
    await expect(
      q(
        "INSERT INTO pm_occurrence (tenant_id, pm_plan_id, machine_id, planned_on, state) VALUES (:tenant, $1, $2, '2027-02-01', 'postponed')",
        [id('1', '25'), id('1', '08')],
      ),
    ).rejects.toThrow(/pm_occurrence_state_check/);
  });

  it('plans a machine once per plan and day, and gives a ticket to one occurrence', async () => {
    const again =
      'INSERT INTO pm_occurrence (tenant_id, pm_plan_id, machine_id, planned_on, ticket_id) VALUES (:tenant, $1, $2, $3, $4)';
    await expect(q(again, [id('1', '25'), id('1', '08'), '2026-12-20', null])).rejects.toThrow(
      /pm_occurrence_plan_machine_day_unique/,
    );
    await expect(
      q(again, [id('1', '25'), id('1', '08'), '2027-01-20', id('1', '0e')]),
    ).rejects.toThrow(/pm_occurrence_ticket_unique/);
    await expect(
      q(
        'INSERT INTO pm_assignment (tenant_id, pm_occurrence_id, person_id) VALUES (:tenant, $1, $2)',
        [id('1', '32'), id('1', '02')],
      ),
    ).rejects.toThrow(/pm_assignment_once/);
  });
});

describe('manpower board', () => {
  it('ties a machine position to a machine and a support post to none', async () => {
    await expect(
      q(
        "INSERT INTO position (tenant_id, kind, cell, label) VALUES (:tenant, 'machine', '1', 'VC-2')",
      ),
    ).rejects.toThrow(/position_kind_machine/);
    await expect(
      q(
        "INSERT INTO position (tenant_id, kind, cell, label, machine_id) VALUES (:tenant, 'support', '1', 'Deburring', $1)",
        [id('1', '08')],
      ),
    ).rejects.toThrow(/position_kind_machine/);
    await q(
      `INSERT INTO position (tenant_id, kind, cell, section, label, machine_group, required)
       VALUES (:tenant, 'support', '1', 'Copper spray', 'Deburring', 'Deburring', '{"1": 2}')`,
    );
    // The planner keeps a machine listed twice, so a second position on the same machine is allowed.
    await q(
      "INSERT INTO position (tenant_id, kind, cell, label, machine_id) VALUES (:tenant, 'machine', '1', 'VC-1 (2)', $1)",
      [id('1', '08')],
    );
  });

  it('places a person once per position and shift, and on two positions in one shift', async () => {
    const place =
      'INSERT INTO placement (tenant_id, position_id, shift_code, person_id, hours) VALUES (:tenant, $1, $2, $3, $4)';
    await expect(q(place, [id('1', '34'), '1', id('1', '02'), 8])).rejects.toThrow(
      /placement_once/,
    );
    await expect(q(place, [id('1', '34'), 'third shift', id('1', '02'), 8])).rejects.toThrow(
      /placement_shift_code_check/,
    );
    const second = await db.query("SELECT id FROM position WHERE label = 'VC-1 (2)'");
    // Migration 0035 (ADR 0100): a second position in one shift only for a person who agreed to two machines, and on
    // a long shift only when they agreed to that too.
    await expect(q(place, [second.rows[0].id, '1', id('1', '02'), 12])).rejects.toThrow(
      /placement_no_double_booking|already stands on another position/,
    );
    await db.query(
      'UPDATE person SET two_machines = true, two_machines_long = true WHERE id = $1',
      [id('1', '02')],
    );
    await q(place, [second.rows[0].id, '1', id('1', '02'), 12]);
    expect(await count('placement')).toBe(2);
    await db.query('DELETE FROM placement WHERE position_id = $1', [second.rows[0].id]);
    await db.query(
      'UPDATE person SET two_machines = NULL, two_machines_long = NULL WHERE id = $1',
      [id('1', '02')],
    );
  });

  it('holds the planner columns on person, one employee code per plant', async () => {
    await db.query(
      `UPDATE person SET employee_code = '9001', employment_type = 'contract', max_shift_hours = 12,
         works_sunday = true, two_machines = false, machine_group = 'Turning Center', fixed_shift = '1',
         roster_role = 'operator'
       WHERE id = $1`,
      [id('1', '02')],
    );
    await expect(
      db.query("UPDATE person SET employment_type = 'casual' WHERE id = $1", [id('1', '02')]),
    ).rejects.toThrow(/person_employment_type_check/);
    await expect(
      q("INSERT INTO person (tenant_id, name, employee_code) VALUES (:tenant, 'Second', '9001')"),
    ).rejects.toThrow(/person_employee_code_unique/);
    await asPlant(B);
    // The same code in another plant is another person.
    await db.query("UPDATE person SET employee_code = '9001' WHERE id = $1", [id('2', '02')]);
    await asPlant(A);
  });

  it('approves a snapshot with a person and a time together', async () => {
    await expect(
      db.query('UPDATE plan_snapshot SET approved_at = now() WHERE id = $1', [id('1', '36')]),
    ).rejects.toThrow(/plan_snapshot_approval_pair/);
    await expect(
      db.query(`UPDATE plan_snapshot SET placements = '{}' WHERE id = $1`, [id('1', '36')]),
    ).rejects.toThrow(/plan_snapshot_placements_check/);
  });
});

describe('conversation', () => {
  it('gives a thread exactly the one work object its kind names', async () => {
    const bad: [string, unknown[]][] = [
      ["INSERT INTO thread (tenant_id, kind) VALUES (:tenant, 'machine')", []],
      [
        "INSERT INTO thread (tenant_id, kind, ticket_id, machine_id) VALUES (:tenant, 'ticket', $1, $2)",
        [id('1', '0e'), id('1', '08')],
      ],
      ["INSERT INTO thread (tenant_id, kind) VALUES (:tenant, 'room')", []],
      [
        "INSERT INTO thread (tenant_id, kind, title, machine_id) VALUES (:tenant, 'room', 'Cell 1', $1)",
        [id('1', '08')],
      ],
    ];
    for (const [sql, params] of bad)
      await expect(q(sql, params), sql).rejects.toThrow(/thread_target/);
    await expect(
      q("INSERT INTO thread (tenant_id, kind, ticket_id) VALUES (:tenant, 'ticket', $1)", [
        id('1', '0e'),
      ]),
    ).rejects.toThrow(/thread_ticket_unique/);
    await q("INSERT INTO thread (tenant_id, kind, machine_id) VALUES (:tenant, 'machine', $1)", [
      id('1', '08'),
    ]);
    await q("INSERT INTO thread (tenant_id, kind, pm_occurrence_id) VALUES (:tenant, 'pm', $1)", [
      id('1', '32'),
    ]);
    await q(
      "INSERT INTO thread (tenant_id, kind, title) VALUES (:tenant, 'room', 'Shift handover')",
    );
  });

  it('numbers messages once per thread and stores a resent message once', async () => {
    const post =
      'INSERT INTO message (tenant_id, thread_id, seq, kind, author_person_id, body, client_key) VALUES (:tenant, $1, $2, $3, $4, $5, $6)';
    const thread = id('1', '37');
    await expect(q(post, [thread, 1, 'text', id('1', '02'), 'again', 'k-2'])).rejects.toThrow(
      /message_thread_seq_unique/,
    );
    await expect(q(post, [thread, 2, 'text', id('1', '02'), 'again', 'seed-1'])).rejects.toThrow(
      /message_client_key_unique/,
    );
    await expect(q(post, [thread, 2, 'text', null, 'nobody', 'k-3'])).rejects.toThrow(
      /message_author/,
    );
    await q(post, [thread, 2, 'system', null, null, null]);
    await q(post, [thread, 3, 'text', id('1', '02'), 'Photo attached', 'k-4']);
  });

  it('attaches a file to a message, and takes a shared document', async () => {
    await db.query("UPDATE file SET message_id = $1, kind = 'document' WHERE id = $2", [
      id('1', '38'),
      id('1', '13'),
    ]);
    await expect(
      db.query("UPDATE file SET kind = 'drawing' WHERE id = $1", [id('1', '13')]),
    ).rejects.toThrow(/file_kind_check/);
    await db.query("UPDATE file SET message_id = NULL, kind = 'pdf' WHERE id = $1", [
      id('1', '13'),
    ]);
  });

  it('keeps one membership per person and thread', async () => {
    await expect(
      q('INSERT INTO thread_member (tenant_id, thread_id, person_id) VALUES (:tenant, $1, $2)', [
        id('1', '37'),
        id('1', '02'),
      ]),
    ).rejects.toThrow(/thread_member_once/);
    await db.query('UPDATE thread_member SET last_read_seq = 3, muted = true WHERE id = $1', [
      id('1', '39'),
    ]);
  });
});

describe('boards and glossary', () => {
  it('gives a board one owner, one default per owner and at most 24 cards', async () => {
    await expect(
      q("INSERT INTO dashboard (tenant_id, name) VALUES (:tenant, 'Nobody')"),
    ).rejects.toThrow(/dashboard_one_owner/);
    await expect(
      q(
        "INSERT INTO dashboard (tenant_id, name, owner_role, owner_person_id) VALUES (:tenant, 'Both', 'head', $1)",
        [id('1', '02')],
      ),
    ).rejects.toThrow(/dashboard_one_owner/);
    await expect(
      q(
        "INSERT INTO dashboard (tenant_id, name, owner_role, is_default) VALUES (:tenant, 'Second default', 'head', true)",
      ),
    ).rejects.toThrow(/dashboard_role_default_unique/);
    await q(
      "INSERT INTO dashboard (tenant_id, name, owner_role) VALUES (:tenant, 'Spare view', 'head')",
    );
    await q(
      "INSERT INTO dashboard (tenant_id, name, owner_person_id, is_default) VALUES (:tenant, 'Mine', $1, true)",
      [id('1', '02')],
    );
    const many = JSON.stringify(Array.from({ length: 25 }, (_, i) => ({ widget: `w${i}` })));
    await expect(
      db.query('UPDATE dashboard SET items = $1 WHERE id = $2', [many, id('1', '3a')]),
    ).rejects.toThrow(/dashboard_items_check/);
  });

  it('takes a Hindi glossary term in both scripts', async () => {
    await q(
      "INSERT INTO glossary_term (tenant_id, source, english, direction) VALUES (:tenant, 'rissav', 'leakage', 'hi-Latn'), (:tenant, 'रिसाव', 'leakage', 'hi')",
    );
    await expect(
      q(
        "INSERT INTO glossary_term (tenant_id, source, english, direction) VALUES (:tenant, 'x', 'y', 'mr')",
      ),
    ).rejects.toThrow(/glossary_term_direction_check/);
  });
});

describe('erasing a person', () => {
  it('clears the planner columns and takes the name out of every message of the plant', async () => {
    const admin = new Client({ connectionString: adminUrl });
    await admin.connect();
    try {
      const person = '10000000-0000-0000-0000-0000000000f1';
      await admin.query(
        `INSERT INTO person (id, tenant_id, name, short_name, employee_code, employment_type, max_shift_hours,
           works_sunday, two_machines, machine_group, fixed_shift, roster_role)
         VALUES ($1, $2, 'Testperson Leaver', 'Leaverbhai', '9100', 'permanent', 10, true, true, 'Turnmill', '2', 'setter')`,
        [person, A],
      );
      await admin.query(
        `INSERT INTO message (tenant_id, thread_id, seq, author_person_id, body) VALUES
           ($1, $2, 50, $3, 'I am Testperson Leaver, on my way'),
           ($1, $2, 51, $4, 'Ask leaverbhai for the key. Leaverbhais locker is not his name.')`,
        [A, id('1', '37'), person, id('1', '02')],
      );
      await admin.query(
        `INSERT INTO thread (id, tenant_id, kind, title) VALUES ($1, $2, 'room', 'Leaverbhai and the night shift')`,
        ['10000000-0000-0000-0000-0000000000f2', A],
      );
      // A message and a room title already at their length limit: the longer replacement must not block the erasure.
      await admin.query(
        `INSERT INTO message (tenant_id, thread_id, seq, author_person_id, body) VALUES ($1, $2, 52, $3, $4)`,
        [A, id('1', '37'), id('1', '02'), `Leaverbhai ${'x'.repeat(3989)}`],
      );
      await admin.query(
        `INSERT INTO thread (id, tenant_id, kind, title) VALUES ($1, $2, 'room', $3)`,
        ['10000000-0000-0000-0000-0000000000f3', A, `Leaverbhai ${'y'.repeat(109)}`],
      );
      await admin.query('BEGIN');
      await admin.query('SET LOCAL ROLE app_router');
      await admin.query('SELECT erase_person($1, $2, $3, $4, $5, $6)', [
        A,
        person,
        'REQ-17',
        'operator',
        'ab'.repeat(32),
        'cd'.repeat(32),
      ]);
      await admin.query('COMMIT');
      const row = await admin.query(
        `SELECT name, employee_code, employment_type, max_shift_hours, works_sunday, two_machines,
                machine_group, fixed_shift, roster_role FROM person WHERE id = $1`,
        [person],
      );
      expect(row.rows[0]).toEqual({
        name: 'Former staff',
        employee_code: null,
        employment_type: null,
        max_shift_hours: null,
        works_sunday: null,
        two_machines: null,
        machine_group: null,
        fixed_shift: null,
        roster_role: null,
      });
      const bodies = await admin.query(
        'SELECT body FROM message WHERE thread_id = $1 AND seq IN (50, 51) ORDER BY seq',
        [id('1', '37')],
      );
      expect(bodies.rows.map((r) => r.body)).toEqual([
        'I am Former staff, on my way',
        'Ask Former staff for the key. Leaverbhais locker is not his name.',
      ]);
      expect(
        (
          await admin.query(
            "SELECT title FROM thread WHERE id = '10000000-0000-0000-0000-0000000000f2'",
          )
        ).rows,
      ).toEqual([{ title: 'Former staff and the night shift' }]);
      const full = await admin.query(
        `SELECT (SELECT body FROM message WHERE thread_id = $1 AND seq = 52) AS body,
                (SELECT title FROM thread WHERE id = '10000000-0000-0000-0000-0000000000f3') AS title`,
        [id('1', '37')],
      );
      expect(full.rows[0].body).toBe(`Former staff ${'x'.repeat(3987)}`);
      expect(full.rows[0].title).toBe(`Former staff ${'y'.repeat(107)}`);
      // Another plant's messages are never touched, and the trigger's owner can do nothing else to a message.
      expect(
        (await admin.query('SELECT body FROM message WHERE tenant_id = $1', [B])).rows,
      ).toEqual([{ body: 'Bearing is on order' }]);
      const rights = await admin.query(
        `SELECT has_table_privilege('app_router', 'public.message', 'DELETE') AS del,
                has_table_privilege('app_router', 'public.message', 'INSERT') AS ins,
                has_table_privilege('app_router', 'public.thread', 'DELETE') AS thread_del,
                has_function_privilege('app_user', 'person_erased_scrub_work()', 'EXECUTE') AS app_runs`,
      );
      expect(rights.rows[0]).toEqual({
        del: false,
        ins: false,
        thread_del: false,
        app_runs: false,
      });
    } finally {
      await admin.query('ROLLBACK').catch(() => undefined);
      await admin.end();
    }
  });
});

describe('the revert', () => {
  it('refuses while a shared document or a Hindi term exists, then drops everything and the runner re-applies it', async () => {
    await db.query('RESET ROLE');
    await db.query(DOWN_0060);
    await expect(db.query(DOWN)).rejects.toThrow(
      /Revert stopped: .*Hindi.*Restore the snapshot instead/,
    );
    await db.query('ROLLBACK');
    // The app role cannot delete a glossary term (0012), so the owner removes the Hindi ones, as plant A.
    await db.query("DELETE FROM glossary_term WHERE direction IN ('hi', 'hi-Latn')");
    await db.query('SET ROLE app_user');
    await db.query("UPDATE file SET kind = 'document' WHERE id = $1", [id('1', '13')]);
    await db.query('RESET ROLE');
    await expect(db.query(DOWN)).rejects.toThrow(/Revert stopped: .*document/);
    await db.query('ROLLBACK');
    await db.query('SET ROLE app_user');
    await asPlant(A);
    await db.query("UPDATE file SET kind = 'pdf' WHERE id = $1", [id('1', '13')]);
    await db.query('RESET ROLE');

    await db.query(DOWN);
    const gone = await db.query(
      `SELECT NOT EXISTS (SELECT 1 FROM pg_class WHERE relnamespace = 'public'::regnamespace AND relname = ANY($1))
         AND to_regprocedure('person_erased_scrub_work()') IS NULL
         AND NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public'
                         AND ((table_name = 'person' AND column_name IN ('employee_code', 'employment_type',
                               'max_shift_hours', 'works_sunday', 'two_machines', 'machine_group', 'fixed_shift',
                               'roster_role'))
                           OR (table_name = 'file' AND column_name = 'message_id'))) AS gone`,
      [TABLES],
    );
    expect(gone.rows[0].gone).toBe(true);
    const forced = await db.query(
      "SELECT bool_and(relforcerowsecurity) AS forced FROM pg_class WHERE relname IN ('file', 'glossary_term')",
    );
    expect(forced.rows[0].forced).toBe(true);

    const reapplied = await runMigration();
    expect(reapplied.stdout).toContain('applied 0017_work_foundation.sql');
    const back = await db.query(
      `SELECT count(*)::int AS n FROM pg_class WHERE relnamespace = 'public'::regnamespace AND relname = ANY($1)`,
      [TABLES],
    );
    expect(back.rows[0].n).toBe(TABLES.length);
  });
});
