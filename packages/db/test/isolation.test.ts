import { randomUUID } from 'node:crypto';
import type { Client } from 'pg';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startMigratedDb } from './migrated.js';

const D17_TABLES = [
  ...'audit_log breakdown_report breakdown_report_person command_idempotency crew_member file glossary_term import_batch import_row list_item login machine machine_group machine_move person platform_access push_subscription ref_counter segment session setting shift sla_policy sla_timer tenant ticket ticket_event work_segment'.split(
    ' ',
  ),
  ...'roster_entry escalation_rule notification kpi_snapshot forecast intervention pm_plan asset_register ai_suggestion document document_chunk wa_message'.split(
    ' ',
  ),
  // ADR 0082 (14 Dec 2026) amends D17: eleven tables for spares, the PM workflow, the manpower planner, conversation
  // and boards. The rule itself stands: a table only when the data cannot live in an existing one.
  ...'spare spare_issue pm_occurrence pm_assignment position placement plan_snapshot thread message thread_member dashboard'.split(
    ' ',
  ),
];
const DATED_TABLES: Record<string, string> = {
  access_role: 'ADR 0130, 14 Dec 2026: the access map (Nimish, project chat 14 Dec)',
  emergency:
    'ADR 0185, 16 Dec 2026: the emergency button (Nimish, thread "Build the emergency red button", 16 Dec)',
  document_question:
    'ADR 0165, 15 Dec 2026: questions asked of machine manuals (Nimish, thread card 15 Dec)',
  machine_model:
    'ADR 0280, 22 Dec 2026: maker specs kept once per machine model (Nimish, thread "Show machine capacity by size", 22 Dec)',
  pm_type:
    'ADR 0278, 23 Dec 2026: the PMs a company runs beside the full one (Nimish, card "Approve all four", 23 Dec)',
  pm_check:
    'ADR 0278, 23 Dec 2026: the checks ticked at a machine, one a day (Nimish, card "Approve all four", 23 Dec)',
  feedback_report:
    'ADR 0285, 22 Dec 2026: reports from inside the app, kept until GitHub has them (Nimish, thread "Add report-a-bug button", 22 Dec)',
  fault_code_rule:
    'ADR 0331, 24 Dec 2026: word rules a plant approves for the part and fault reader (Nimish, thread "Build part and fault codes", 24 Dec)',
  floor_phone:
    'ADR 0340, 29 Dec 2026: phones and code screens linked for Floor Mode (Nimish, thread "Build Floor Mode HR system", 29 Dec)',
  floor_log:
    'ADR 0340, 29 Dec 2026: the append-only Floor Mode log (Nimish, thread "Build Floor Mode HR system", 29 Dec)',
  service_type:
    'ADR 0343, 29 Dec 2026: the AMC, warranty, legal test and calibration types a plant keeps (Nimish, card "Approve, build it", 29 Dec)',
  floor_key:
    'ADR 0340, 29 Dec 2026: the gate-code key no login may read (Nimish, thread "Build Floor Mode HR system", 29 Dec)',
  document_page:
    'ADR 0166, 1 Jan 2027: each page of a manual as read, with its picture, for the page check (Nimish, thread "Build Ask the manual", 1 Jan)',
  leave_request:
    'ADR 0431, 1 Jan 2027: leave requests signed by the company\'s approval steps (Nimish, thread "Add leave requests with approvals", 1 Jan)',
  task_series:
    'ADR 0450, 1 Jan 2027: a plant task that repeats like a calendar event (Nimish, thread "Plan tasks not linked to machines", 1 Jan)',
  travel_claim:
    'ADR 0420, 1 Jan 2027: a person\'s month of travel, sent and signed (Nimish, thread "Add travel claim form to Desk", 1 Jan)',
  travel_trip:
    'ADR 0420, 1 Jan 2027: each trip logged on the Desk at its rate (Nimish, thread "Add travel claim form to Desk", 1 Jan)',
};

const ROUTER_TABLES =
  'person login session push_subscription ticket ticket_event work_segment crew_member breakdown_report breakdown_report_person file import_batch import_row audit_log command_idempotency sla_policy ai_suggestion setting message thread emergency document_question pm_occurrence floor_log leave_request'.split(
    ' ',
  );

const A = '10000000-0000-0000-0000-000000000001';
const B = '20000000-0000-0000-0000-000000000001';
let container: StartedPostgreSqlContainer;
let db: Client;
let tenantTables: string[] = [];

const TABLES_SQL = `SELECT c.relname FROM pg_class c
  WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r','p') ORDER BY 1`;
const TENANT_TABLES_SQL = `SELECT c.relname FROM pg_class c JOIN pg_attribute a ON a.attrelid = c.oid
  WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r','p')
  AND a.attname = 'tenant_id' AND NOT a.attisdropped ORDER BY 1`;

async function names(sql: string): Promise<string[]> {
  return (await db.query(sql)).rows.map((row) => row.relname as string);
}

function budgetProblems(tables: string[]): string[] {
  return tables
    .filter((t) => !D17_TABLES.includes(t) && !(t in DATED_TABLES))
    .map((t) => `${t}: not in D17's table list`);
}

async function rowProblems(tables: string[]): Promise<string[]> {
  const problems: string[] = [];
  for (const tenant of [A, B]) {
    await setTenant(tenant);
    for (const table of tables) {
      const n = await count(table);
      if (n !== 1) problems.push(`${table} as ${tenant}: ${n} rows`);
    }
  }
  return problems;
}

async function setTenant(id?: string): Promise<void> {
  if (id) await db.query("SELECT set_config('app.tenant_id', $1, false)", [id]);
  else await db.query('RESET app.tenant_id');
}

async function count(table: string): Promise<number> {
  const result = await db.query(`SELECT count(*)::int AS n FROM ${table}`);
  return result.rows[0].n as number;
}

beforeAll(async () => {
  ({ container, client: db } = await startMigratedDb());
  tenantTables = await names(TENANT_TABLES_SQL);
  await db.query('SET ROLE app_user');
}, 120_000);

afterAll(async () => {
  await db?.end();
  await container?.stop();
});

describe('schema v1 isolation', () => {
  it('enables and forces RLS on every tenant table, with one tenant_isolation policy each', async () => {
    const result = await db.query(
      `SELECT relname, relrowsecurity, relforcerowsecurity
       FROM pg_class
       WHERE relnamespace = 'public'::regnamespace AND relname = ANY($1)`,
      [tenantTables],
    );
    expect(result.rows).toHaveLength(tenantTables.length);
    for (const row of result.rows) {
      expect(row.relrowsecurity, `${row.relname} RLS`).toBe(true);
      expect(row.relforcerowsecurity, `${row.relname} FORCE`).toBe(true);
    }
    const policies = await db.query(
      `SELECT tablename, policyname, roles::text AS roles FROM pg_policies
       WHERE schemaname = 'public' ORDER BY tablename, policyname`,
    );
    const definer = policies.rows.filter((row) => row.policyname === 'router_definer');
    expect(definer.map((row) => row.tablename)).toEqual([...ROUTER_TABLES].sort());
    for (const row of definer) expect(row.roles, `${row.tablename} role`).toBe('{app_router}');
    for (const row of policies.rows.filter((r) => r.policyname === 'backup_read'))
      expect(row.roles, `${row.tablename} backup role`).toBe('{app_backup}');
    for (const table of tenantTables) {
      const names = policies.rows.filter((row) => row.tablename === table);
      // backup_read (migration 0016): the weekly dump's read-only role sees every row, nothing else does.
      const expected = [
        'tenant_isolation',
        'backup_read',
        ...(ROUTER_TABLES.includes(table) ? ['router_definer'] : []),
      ];
      expect(names.map((row) => row.policyname).sort(), `${table} policies`).toEqual(
        expected.sort(),
      );
    }
    const columns = await db.query(
      `SELECT table_name FROM information_schema.columns
       WHERE table_schema = 'public' AND column_name = 'tenant_id' AND table_name = ANY($1)`,
      [tenantTables],
    );
    expect(columns.rows).toHaveLength(tenantTables.length);
  });

  it('gives neither app_user nor app_router a bypass', async () => {
    const result = await db.query(
      "SELECT rolname, rolbypassrls FROM pg_roles WHERE rolname IN ('app_user', 'app_router') ORDER BY rolname",
    );
    expect(result.rows).toEqual([
      { rolname: 'app_router', rolbypassrls: false },
      { rolname: 'app_user', rolbypassrls: false },
    ]);
  });

  it('shows each tenant exactly its own row in every table', async () => {
    expect(tenantTables).toContain('breakdown_report_person');
    expect(await rowProblems(tenantTables)).toEqual([]);
  });

  it('allows no table outside the D17 budget', async () => {
    expect(D17_TABLES).toHaveLength(51);
    expect(budgetProblems(await names(TABLES_SQL))).toEqual([]);
  });

  it('catches a planted table', async () => {
    await db.query('RESET ROLE');
    await db.query('BEGIN');
    try {
      await db.query(
        'CREATE TABLE stray_widget (id uuid PRIMARY KEY, tenant_id uuid NOT NULL); GRANT SELECT ON stray_widget TO app_user',
      );
      expect(budgetProblems(await names(TABLES_SQL))).toEqual([
        "stray_widget: not in D17's table list",
      ]);
      expect(await names(TENANT_TABLES_SQL)).toContain('stray_widget');
      await db.query('SET LOCAL ROLE app_user');
      expect(await rowProblems(['stray_widget'])).toEqual([
        `stray_widget as ${A}: 0 rows`,
        `stray_widget as ${B}: 0 rows`,
      ]);
    } finally {
      await db.query('ROLLBACK');
      await db.query('SET ROLE app_user');
    }
  });

  it('returns zero rows when app.tenant_id is unset', async () => {
    await setTenant();
    for (const table of tenantTables) expect(await count(table), `${table} unset`).toBe(0);
  });

  it('does not let app_user read tenant directly', async () => {
    await expect(db.query('SELECT * FROM tenant')).rejects.toThrow(/permission denied/);
  });

  it('discovers policy tenants narrowly and grants queue access to app_api', async () => {
    await setTenant();
    const tenants = await db.query('SELECT * FROM tenants_with_sla_policies() ORDER BY tenant_id');
    expect(tenants.rows).toEqual([{ tenant_id: A }, { tenant_id: B }]);
    const grants = await db.query(
      `SELECT
         has_schema_privilege('app_api', 'pgboss', 'USAGE') AS schema_usage,
         has_table_privilege('app_api', 'pgboss.version', 'SELECT') AS version_select,
         has_table_privilege('app_api', 'pgboss.version', 'INSERT') AS version_insert`,
    );
    expect(grants.rows).toEqual([
      { schema_usage: true, version_select: true, version_insert: true },
    ]);
  });

  it('resolves the tenant by slug and the session token across tenants', async () => {
    await setTenant(A);
    const tenant = await db.query("SELECT * FROM tenant_by_slug('cosmos')");
    expect(tenant.rows).toEqual([
      { id: A, slug: 'cosmos', name: 'Cosmos', language: 'en', time_zone: 'Asia/Kolkata' },
    ]);
    const session = await db.query("SELECT * FROM auth_lookup('token-b')");
    expect(session.rows[0]).toMatchObject({
      tenant_id: B,
      shared: true,
      acting_person_id: '20000000-0000-0000-0000-000000000002',
    });
  });

  it('rejects a missing, expired or revoked session', async () => {
    await setTenant(A);
    await db.query(
      `INSERT INTO session (id, tenant_id, login_id, token_hash, expires_at)
       VALUES ($1, $2, $3, 'expired-token', now() - interval '1 day'),
              ($4, $2, $3, 'revoked-token', now() + interval '1 day')`,
      [randomUUID(), A, '10000000-0000-0000-0000-000000000003', randomUUID()],
    );
    await db.query("UPDATE session SET revoked_at = now() WHERE token_hash = 'revoked-token'");
    for (const token of ['missing-token', 'expired-token', 'revoked-token']) {
      expect((await db.query('SELECT * FROM auth_lookup($1)', [token])).rows).toHaveLength(0);
    }
    await db.query(
      "UPDATE login SET disabled_at = now() WHERE id = '10000000-0000-0000-0000-000000000003'",
    );
    expect((await db.query("SELECT * FROM auth_lookup('token-a')")).rows).toHaveLength(0);
    await db.query(
      "UPDATE login SET disabled_at = NULL WHERE id = '10000000-0000-0000-0000-000000000003'",
    );
    await db.query("DELETE FROM session WHERE token_hash IN ('expired-token', 'revoked-token')");
  });

  it('enforces ticket event and command idempotency uniqueness', async () => {
    await setTenant(A);
    await expect(
      db.query(
        "INSERT INTO ticket_event (tenant_id, ticket_id, seq, type) VALUES ($1, $2, 1, 'down')",
        [A, '10000000-0000-0000-0000-00000000000e'],
      ),
    ).rejects.toThrow(/duplicate key/);
    await expect(
      db.query(
        "INSERT INTO command_idempotency (tenant_id, login_id, key, command, request_hash) VALUES ($1, $2, 'seed-a', 'raise', 'seed-a')",
        [A, '10000000-0000-0000-0000-000000000003'],
      ),
    ).rejects.toThrow(/duplicate key/);
    await expect(
      db.query(
        "INSERT INTO ticket_event (tenant_id, ticket_id, seq, type) VALUES ($1, $2, 2, 'down')",
        [A, '20000000-0000-0000-0000-00000000000e'],
      ),
    ).rejects.toThrow(/foreign key/);
    await expect(
      db.query(
        "INSERT INTO breakdown_report_person (tenant_id, report_id, person_id, role) VALUES ($1, $2, $3, 'done')",
        [A, '10000000-0000-0000-0000-000000000012', '20000000-0000-0000-0000-000000000002'],
      ),
    ).rejects.toThrow(/foreign key/);
  });

  describe('history rows cannot be deleted', () => {
    const tenant = '30000000-0000-0000-0000-000000000001';
    const person = '30000000-0000-0000-0000-000000000002';
    const login = '30000000-0000-0000-0000-000000000003';
    const ticket = '30000000-0000-0000-0000-00000000000e';

    beforeAll(async () => {
      await db.query('RESET ROLE');
      await db.query(
        "INSERT INTO tenant (id, slug, name) VALUES ($1, 'actor-delete', 'Actor Delete')",
        [tenant],
      );
      await db.query("INSERT INTO person (id, tenant_id, name) VALUES ($1, $2, 'Actor')", [
        person,
        tenant,
      ]);
      await db.query(
        "INSERT INTO login (id, tenant_id, person_id, username, password_hash, role, shared) VALUES ($1, $2, $3, 'actor', 'hash', 'technician', false)",
        [login, tenant, person],
      );
      await db.query(
        `INSERT INTO ticket (id, tenant_id, ref, kind, status, problem, reported_at, severity,
           reported_by_person_id, raised_login_id)
         VALUES ($1, $2, 'BD-0001', 'stopped', 'open', 'Actor test', now(), 'S3', $3, $4)`,
        [ticket, tenant, person, login],
      );
      await db.query(
        `INSERT INTO ticket_event (tenant_id, ticket_id, seq, type, login_id, acting_person_id)
         VALUES ($1, $2, 1, 'down', $3, $4)`,
        [tenant, ticket, login, person],
      );
      await db.query('SET ROLE app_user');
      await setTenant(tenant);
    });

    for (const [name, table, id] of [
      ['login that acted on a ticket', 'login', login],
      ['person who appears on a ticket', 'person', person],
    ] as const) {
      it(`refuses to delete a ${name}, and the row remains`, async () => {
        await expect(db.query(`DELETE FROM ${table} WHERE id = $1`, [id])).rejects.toThrow(
          /permission denied/,
        );
        await db.query('RESET ROLE');
        try {
          await expect(db.query(`DELETE FROM ${table} WHERE id = $1`, [id])).rejects.toThrow(
            /foreign key/,
          );
          const rows = await db.query(`SELECT id FROM ${table} WHERE id = $1`, [id]);
          expect(rows.rows).toHaveLength(1);
        } finally {
          await db.query('SET ROLE app_user');
        }
      });
    }
  });

  it('keeps the audit log append-only for the app role', async () => {
    await setTenant(A);
    await expect(
      db.query("UPDATE audit_log SET action = 'tamper' WHERE tenant_id = $1", [A]),
    ).rejects.toThrow(/permission denied/);
    await expect(db.query('DELETE FROM audit_log WHERE tenant_id = $1', [A])).rejects.toThrow(
      /permission denied/,
    );
  });

  it('rejects a report or logo file from another tenant', async () => {
    await setTenant(A);
    await expect(
      db.query('UPDATE breakdown_report SET signature_file_id = $1 WHERE id = $2', [
        '20000000-0000-0000-0000-000000000013',
        '10000000-0000-0000-0000-000000000012',
      ]),
    ).rejects.toThrow(/foreign key/);
    await db.query('RESET ROLE');
    try {
      await expect(
        db.query('UPDATE tenant SET logo_file_id = $1 WHERE id = $2', [
          '20000000-0000-0000-0000-000000000013',
          A,
        ]),
      ).rejects.toThrow(/logo file must belong/);
    } finally {
      await db.query('SET ROLE app_user');
    }
  });

  it('scopes push endpoints to the tenant', async () => {
    await setTenant(B);
    await db.query(
      "INSERT INTO push_subscription (id, tenant_id, login_id, acting_person_id, endpoint) VALUES ($1, $2, $3, $4, 'https://push.example/a')",
      [
        randomUUID(),
        B,
        '20000000-0000-0000-0000-000000000003',
        '20000000-0000-0000-0000-000000000002',
      ],
    );
    expect(await count('push_subscription')).toBe(2);
    await db.query(
      "DELETE FROM push_subscription WHERE endpoint = 'https://push.example/a' AND tenant_id = $1",
      [B],
    );
  });
});
