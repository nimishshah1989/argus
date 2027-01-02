import { execFile, spawn } from 'node:child_process';
import { pgvectorContainer } from './pg-container.js';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { Client, Pool } from 'pg';
import { expect, it } from 'vitest';
import { applyAppMigrations, withoutBypassGrant } from '../../../scripts/migrate.js';
import { appApiPasswordStatement, scramVerifier } from '../../../scripts/app-api-password.js';
import { endPool } from './end-pool.js';

const execFileAsync = promisify(execFile);
const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const MIGRATIONS = new URL('../migrations/', import.meta.url);
const FILES = readdirSync(MIGRATIONS)
  .filter((name) => name.endsWith('.sql'))
  .sort();

const ARTIFACTS: Record<string, string> = {
  '0001_schema_v1.sql': `SELECT to_regclass('public.tenant') IS NOT NULL
    AND to_regclass('public.ticket_event') IS NOT NULL
    AND to_regprocedure('tenant_info(uuid)') IS NOT NULL AS installed`,
  '0002_app_api_role.sql':
    "SELECT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_api') AS installed",
  '0003_command_idempotency_binding.sql': `SELECT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'command_idempotency_tenant_login_key_key'
  ) AS installed`,
  '0004_cancel_time.sql': `SELECT EXISTS (
    SELECT 1 FROM information_schema.columns WHERE table_name = 'ticket' AND column_name = 'cancelled_at'
  ) AS installed`,
  '0005_ticket_tag.sql': "SELECT to_regclass('public.ticket_tag') IS NOT NULL AS installed",
  '0006_severity_matrix.sql': `SELECT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'ticket_severity_check'
  ) AND EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'ticket' AND column_name = 'severity' AND is_nullable = 'NO'
  ) AS installed`,
  '0007_sla_policy_timer.sql': `SELECT to_regclass('public.sla_policy') IS NOT NULL
    AND to_regclass('public.sla_timer') IS NOT NULL
    AND to_regprocedure('tenants_with_sla_policies()') IS NOT NULL AS installed`,
  '0008_ai_suggestion.sql': "SELECT to_regclass('public.ai_suggestion') IS NOT NULL AS installed",
  '0009_history_cannot_be_lost.sql': `SELECT to_regprocedure('import_undo(uuid,uuid,text)') IS NOT NULL
    AND to_regclass('public.ticket_tag') IS NULL AS installed`,
  '0010_retention_support.sql':
    "SELECT to_regprocedure('job_tenant_ids()') IS NOT NULL AS installed",
  '0011_tenant_profile.sql': `SELECT to_regprocedure('tenant_update_profile(text,text,text)') IS NOT NULL
    AND to_regprocedure('tenant_set_logo(uuid)') IS NOT NULL
    AND to_regprocedure('tenant_logo(text)') IS NOT NULL
    AND EXISTS (SELECT 1 FROM information_schema.columns
                WHERE table_name = 'file' AND column_name = 'content') AS installed`,
  '0012_m2_schema.sql': `SELECT to_regclass('public.roster_entry') IS NOT NULL
    AND to_regclass('public.escalation_rule') IS NOT NULL
    AND to_regclass('public.notification') IS NOT NULL AS installed`,
  '0013_batch1.sql': `SELECT to_regclass('public.ticket_closed_idx') IS NOT NULL
    AND EXISTS (SELECT 1 FROM information_schema.columns
                WHERE table_name = 'push_subscription' AND column_name = 'session_id')
    AND EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'session_signout_drops_push')
    AND EXISTS (SELECT 1 FROM information_schema.columns
                WHERE table_name = 'person' AND column_name = 'erasure_hash')
    AND EXISTS (SELECT 1 FROM information_schema.columns
                WHERE table_name = 'person' AND column_name = 'erasure_name_hash')
    AND to_regprocedure('erase_person(uuid,uuid,text,text,text,text)') IS NOT NULL
    AND to_regprocedure('erase_person(uuid,uuid,text,text)') IS NULL AS installed`,
  '0014_m4a_schema.sql': `SELECT to_regclass('public.kpi_snapshot') IS NOT NULL
    AND EXISTS (SELECT 1 FROM information_schema.columns
                WHERE table_name = 'list_item' AND column_name = 'aliases')
    AND EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'person_erased_scrubs_notes')
    AND NOT EXISTS (SELECT 1 FROM information_schema.columns
                    WHERE table_schema = 'public' AND table_name = 'person' AND column_name = 'kind')
    AND NOT EXISTS (SELECT 1 FROM information_schema.columns
                    WHERE table_name = 'ticket' AND column_name IN ('sla_policy_id', 'handback_status')) AS installed`,
  '0015_m4b_schema.sql': `SELECT to_regclass('public.forecast') IS NOT NULL
    AND to_regclass('public.intervention') IS NOT NULL
    AND to_regclass('public.pm_plan') IS NOT NULL
    AND to_regclass('public.asset_register') IS NOT NULL
    AND (SELECT count(*) FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'breakdown_report'
           AND column_name IN ('failure_component', 'failure_mode', 'failure_cause', 'failure_action',
                               'pm_report')) = 5
    AND to_regprocedure('breakdown_report_check_failure_codes()') IS NOT NULL
    AND EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'breakdown_report_failure_codes')
    AND pg_get_constraintdef((SELECT oid FROM pg_constraint WHERE conname = 'ticket_raised_channel_check'))
        LIKE '%''pm''%'
    AND pg_get_constraintdef((SELECT oid FROM pg_constraint WHERE conname = 'ticket_raised_channel_check'))
        LIKE '%''inspection''%' AS installed`,
  '0016_backup_reader.sql': `SELECT to_regrole('app_backup') IS NOT NULL
    AND EXISTS (SELECT 1 FROM pg_policy WHERE polname = 'backup_read') AS installed`,
  '0017_work_foundation.sql': `SELECT (SELECT count(*) FROM pg_class
         WHERE relnamespace = 'public'::regnamespace AND relkind = 'r'
           AND relname IN ('spare', 'spare_issue', 'pm_occurrence', 'pm_assignment', 'position', 'placement',
                           'plan_snapshot', 'thread', 'message', 'thread_member', 'dashboard')) = 11
    AND EXISTS (SELECT 1 FROM information_schema.columns
                WHERE table_schema = 'public' AND table_name = 'person' AND column_name = 'employee_code')
    AND EXISTS (SELECT 1 FROM information_schema.columns
                WHERE table_schema = 'public' AND table_name = 'file' AND column_name = 'message_id')
    AND EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'person_erased_scrubs_work') AS installed`,
  '0030_pm_occurrence_sheet_facts.sql': `SELECT (SELECT count(*) FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'pm_occurrence'
         AND column_name IN ('target_on', 'machine_shift', 'routine')) = 3 AS installed`,
  '0100_report_person_removed.sql': `SELECT EXISTS (
      SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'breakdown_report_person'
         AND column_name = 'removed_at') AS installed`,
  '0105_machine_files.sql': `SELECT EXISTS (
      SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'file' AND column_name = 'machine_id')
    AND to_regclass('public.file_machine_idx') IS NOT NULL AS installed`,
  '0115_same_company_links.sql': `SELECT EXISTS (
      SELECT 1 FROM pg_constraint WHERE conname = 'asset_register_owner_tenant_fk')
    AND EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'intervention_decider_tenant_fk') AS installed`,
  '0121_pm_type.sql': `SELECT to_regclass('public.pm_type') IS NOT NULL
    AND EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pm_plan_type_tenant_fk') AS installed`,
  '0122_pm_check.sql': `SELECT to_regclass('public.pm_check') IS NOT NULL AS installed`,
  '0123_pm_setup.sql': `SELECT count(*) = 3 AS installed FROM information_schema.columns
    WHERE (table_name, column_name) IN (('pm_type', 'covered_by_bigger'), ('pm_plan', 'off_reason'), ('pm_plan', 'starts_on'))`,
  '0125_machine_model.sql': `SELECT to_regclass('public.machine_model') IS NOT NULL AS installed`,
  '0130_feedback_report.sql': `SELECT to_regclass('public.feedback_report') IS NOT NULL AS installed`,
  '0135_pm_occurrence_requests.sql': `SELECT EXISTS (
      SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'pm_occurrence' AND column_name = 'requests')
    AND EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'person_erased_scrubs_pm_requests') AS installed`,
  '0141_fault_code_rule.sql': `SELECT to_regclass('public.fault_code_rule') IS NOT NULL AS installed`,
  // Data only: Cosmos's own form numbers (ADR 0362). On a database without a Cosmos company it changes nothing.
  '0171_leave_request.sql': `SELECT to_regclass('public.leave_request') IS NOT NULL
    AND EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'person_erased_scrubs_leave') AS installed`,
  '0180_plant_tasks.sql': `SELECT to_regclass('public.task_series') IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'ticket' AND column_name = 'task_detail') AS installed`,
  '0162_company_form_numbers.sql': `SELECT EXISTS (
      SELECT 1 FROM setting s JOIN tenant t ON t.id = s.tenant_id
       WHERE t.slug = 'cosmos' AND s.key = 'audit.forms'
         AND s.value #>> '{machines,formNo}' = 'CE-MTN-F-01') AS installed`,
  '0170_travel_claims.sql': `SELECT to_regclass('public.travel_claim') IS NOT NULL
    AND to_regclass('public.travel_trip') IS NOT NULL AS installed`,
  '0153_service_types.sql': `SELECT to_regclass('public.service_type') IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'asset_register' AND column_name = 'contract_id') AS installed`,
  '0150_floor_phones.sql': `SELECT to_regclass('public.floor_phone') IS NOT NULL
    AND to_regclass('public.floor_log') IS NOT NULL AND to_regclass('public.floor_key') IS NOT NULL
    AND EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'person_erased_scrubs_floor_log') AS installed`,
  '0140_fault_codes.sql': `SELECT EXISTS (
      SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'breakdown_report' AND column_name = 'code_source')
    AND EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'report_codes_follow_words') AS installed`,
  '0120_ticket_pm_draft.sql': `SELECT EXISTS (
      SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'ticket' AND column_name = 'pm_draft') AS installed`,
  '0095_emergency.sql': `SELECT to_regclass('public.emergency') IS NOT NULL
    AND EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'person_erased_scrubs_emergency') AS installed`,
  '0087_repair_cards.sql': `SELECT EXISTS (
      SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'document_chunk' AND column_name = 'card')
    AND EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'document_chunk_card_machines') AS installed`,
  '0086_manual_library.sql': `SELECT to_regclass('public.document_page') IS NOT NULL
    AND EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'vector')
    AND EXISTS (
      SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'document_chunk' AND column_name = 'embedding') AS installed`,
  // 0060 already made file_content_kinds; 0080's version is the one that names 'voice'.
  '0085_manuals.sql': `SELECT to_regclass('public.document') IS NOT NULL
    AND to_regclass('public.document_chunk') IS NOT NULL
    AND to_regclass('public.document_question') IS NOT NULL AS installed`,
  '0080_voice_content.sql': `SELECT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conname = 'file_content_kinds' AND pg_get_constraintdef(oid) LIKE '%voice%'
  ) AS installed`,
  '0042_spoken_words.sql': `SELECT EXISTS (
      SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'breakdown_report'
         AND column_name = 'corrective_action_lang')
    AND EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'person_erased_scrubs_spoken') AS installed`,
  '0041_normalised_text.sql': `SELECT (SELECT count(*) FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name IN ('ticket', 'breakdown_report')
           AND column_name ~ '^(problem|action|cause)_(norm|terms)$') = 8
    AND EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'ticket_reading_follows_words')
    AND EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'report_reading_follows_words') AS installed`,
  '0060_conversation_files_direct.sql': `SELECT EXISTS (SELECT 1 FROM information_schema.columns
                WHERE table_schema = 'public' AND table_name = 'file' AND column_name = 'name')
    AND EXISTS (SELECT 1 FROM information_schema.columns
                WHERE table_schema = 'public' AND table_name = 'thread' AND column_name = 'direct_key')
    AND EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'file_content_kinds')
    AND EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'person_erased_scrubs_file_names') AS installed`,
  '0035_roster_rules.sql': `SELECT EXISTS (SELECT 1 FROM information_schema.columns
                WHERE table_schema = 'public' AND table_name = 'position' AND column_name = 'category')
    AND EXISTS (SELECT 1 FROM information_schema.columns
                WHERE table_schema = 'public' AND table_name = 'plan_snapshot' AND column_name = 'locked_at')
    AND EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'placement_no_double_booking') AS installed`,
  '0055_dashboard_shared_with.sql': `SELECT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'dashboard' AND column_name = 'shared_with'
  ) AS installed`,
  '0025_spares_bridge.sql': `SELECT EXISTS (SELECT 1 FROM information_schema.columns
                WHERE table_schema = 'public' AND table_name = 'spare' AND column_name = 'pending')
    AND EXISTS (SELECT 1 FROM information_schema.columns
                WHERE table_schema = 'public' AND table_name = 'spare_issue' AND column_name = 'override_reason')
    AS installed`,
  '0061_thread_announce.sql': `SELECT EXISTS (SELECT 1 FROM information_schema.columns
                WHERE table_schema = 'public' AND table_name = 'thread' AND column_name = 'announce')
    AS installed`,
  '0062_member_delivered.sql': `SELECT EXISTS (SELECT 1 FROM information_schema.columns
                WHERE table_schema = 'public' AND table_name = 'thread_member'
                  AND column_name = 'last_delivered_seq') AS installed`,
  '0065_access_role.sql': `SELECT to_regclass('public.access_role') IS NOT NULL
    AND EXISTS (SELECT 1 FROM information_schema.columns
                WHERE table_schema = 'public' AND table_name = 'login' AND column_name = 'access_role_id')
    AND to_regprocedure('login_check_access_role()') IS NOT NULL
    AND to_regprocedure('access_role_check_base()') IS NOT NULL
    AND EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'login_access_role_check') AS installed`,
  '0036_plan_lock_whole.sql': `SELECT prosrc LIKE '%to_jsonb(NEW)%' AS installed
                               FROM pg_proc WHERE proname = 'plan_snapshot_lock_guard'`,
};

const UPTIMO_MASTER_PASSWORD = 'master-test-password';

interface TestDatabase {
  pool: Pool;
  url: string;
}

async function withRunnerDatabases(
  run: (createDatabase: () => Promise<TestDatabase>) => Promise<void>,
): Promise<void> {
  const container = await pgvectorContainer().start();
  const admin = new Pool({ connectionString: container.getConnectionUri(), max: 1 });
  const pools: Pool[] = [];
  let sequence = 0;
  try {
    await run(async () => {
      sequence += 1;
      const name = `migration_runner_${sequence}`;
      await admin.query(`CREATE DATABASE ${name}`);
      const url = new URL(container.getConnectionUri());
      url.pathname = `/${name}`;
      const pool = new Pool({ connectionString: url.toString(), max: 1 });
      pools.push(pool);
      return { pool, url: url.toString() };
    });
  } finally {
    await Promise.all(pools.map(endPool));
    await endPool(admin);
    await container.stop();
  }
}

function runMigration(url: string, adoptThrough?: string, env: Record<string, string> = {}) {
  return execFileAsync('pnpm', ['tsx', 'scripts/migrate.ts'], {
    cwd: ROOT,
    env: {
      ...process.env,
      MIGRATION_DATABASE_URL: url,
      MIGRATION_ADOPT_THROUGH: adoptThrough ?? '',
      APP_API_PASSWORD: '',
      ...env,
    },
    maxBuffer: 1024 * 1024,
  });
}

async function applyThrough(pool: Pool, lastFile: string): Promise<void> {
  for (const file of FILES) {
    if (file > lastFile) return;
    await pool.query(readFileSync(new URL(file, MIGRATIONS), 'utf8'));
  }
}

async function recordThrough(pool: Pool, lastFile: string): Promise<void> {
  await pool.query(
    'CREATE TABLE IF NOT EXISTS schema_migration (filename text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())',
  );
  for (const file of FILES) {
    if (file > lastFile) return;
    await pool.query('INSERT INTO schema_migration (filename) VALUES ($1)', [file]);
  }
}

async function ledger(pool: Pool): Promise<string[]> {
  const result = await pool.query('SELECT filename FROM schema_migration ORDER BY filename');
  return result.rows.map((row) => row.filename);
}

/**
 * Reverting 0009 on a fully migrated database needs 0035, 0017, 0014 and 0013 reverted first, newest first: the triggers of
 * 0017 and 0014 watch `person.erasure_hash`, which 0013's revert drops, and 0013 replaced `erase_person` with a
 * six-argument version while 0009's revert drops the four-argument one. All three are forgotten by the ledger so the
 * next run applies them again.
 */
async function revertBatch1(pool: Pool): Promise<void> {
  // 0171 (ADR 0431), 0150 (ADR 0340), 0135 (ADR 0316), 0095 (ADR 0185) and 0085 (ADR 0165) hang triggers on
  // `person.erasure_hash`: newest first, before all else.
  await pool.query(
    readFileSync(
      new URL('../migrations/down/0171_leave_request.down.sql', import.meta.url),
      'utf8',
    ),
  );
  await pool.query(
    readFileSync(new URL('../migrations/down/0150_floor_phones.down.sql', import.meta.url), 'utf8'),
  );
  await pool.query(
    readFileSync(
      new URL('../migrations/down/0135_pm_occurrence_requests.down.sql', import.meta.url),
      'utf8',
    ),
  );
  await pool.query(
    readFileSync(new URL('../migrations/down/0095_emergency.down.sql', import.meta.url), 'utf8'),
  );
  // 0087 (ADR 0167) adds card columns to 0086's document_chunk: it goes before 0086.
  await pool.query(
    readFileSync(new URL('../migrations/down/0087_repair_cards.down.sql', import.meta.url), 'utf8'),
  );
  // 0086 (ADR 0166) hangs document_page and the library columns on 0085's tables: it goes first.
  await pool.query(
    readFileSync(
      new URL('../migrations/down/0086_manual_library.down.sql', import.meta.url),
      'utf8',
    ),
  );
  await pool.query(
    readFileSync(new URL('../migrations/down/0085_manuals.down.sql', import.meta.url), 'utf8'),
  );
  // 0042's trigger watches `person.erasure_hash` too, so it goes first.
  await pool.query(
    readFileSync(new URL('../migrations/down/0042_spoken_words.down.sql', import.meta.url), 'utf8'),
  );
  // 0060 changed `thread` (made by 0017) and added one more trigger on `person.erasure_hash`: it goes first.
  await pool.query(
    readFileSync(
      new URL('../migrations/down/0060_conversation_files_direct.down.sql', import.meta.url),
      'utf8',
    ),
  );
  // 0035 (ADR 0100) hangs a trigger on `person.erasure_hash` and columns on 0017's tables, so it goes first.
  // 0035 (ADR 0100) hangs a trigger on `person.erasure_hash` and columns on 0017's tables, so it goes first, after
  // 0036, which replaced one of its functions.
  await pool.query(
    readFileSync(
      new URL('../migrations/down/0036_plan_lock_whole.down.sql', import.meta.url),
      'utf8',
    ),
  );
  await pool.query(
    readFileSync(new URL('../migrations/down/0035_roster_rules.down.sql', import.meta.url), 'utf8'),
  );
  await pool.query(
    readFileSync(
      new URL('../migrations/down/0017_work_foundation.down.sql', import.meta.url),
      'utf8',
    ),
  );
  await pool.query(
    readFileSync(new URL('../migrations/down/0014_m4a_schema.down.sql', import.meta.url), 'utf8'),
  );
  await pool.query(
    readFileSync(new URL('../migrations/down/0013_batch1.down.sql', import.meta.url), 'utf8'),
  );
  await pool.query("DELETE FROM schema_migration WHERE filename = '0013_batch1.sql'");
}

async function expectInstalled(pool: Pool, file: string, installed: boolean): Promise<void> {
  const query = ARTIFACTS[file];
  if (!query) throw new Error(`Missing migration artifact check for ${file}`);
  expect((await pool.query(query)).rows[0]?.installed).toBe(installed);
}

it('runs a fresh database twice without reapplying migrations', async () => {
  await withRunnerDatabases(async (createDatabase) => {
    const { pool, url } = await createDatabase();
    await runMigration(url);
    expect(await ledger(pool)).toEqual(FILES);
    const first = await pool.query(
      'SELECT filename, applied_at FROM schema_migration ORDER BY filename',
    );

    const second = await runMigration(url);
    expect(second.stdout).not.toContain('applied ');
    expect(
      (await pool.query('SELECT filename, applied_at FROM schema_migration ORDER BY filename'))
        .rows,
    ).toEqual(first.rows);
    expect(await ledger(pool)).toEqual(FILES);
  });
}, 120_000);

it('serializes concurrent migration runners through the advisory lock', async () => {
  await withRunnerDatabases(async (createDatabase) => {
    const { pool, url } = await createDatabase();
    await Promise.all([runMigration(url), runMigration(url)]);
    expect(await ledger(pool)).toEqual(FILES);
    await expectInstalled(pool, '0007_sla_policy_timer.sql', true);
  });
}, 120_000);

it('adopts a proven pre-0006 database and applies only the later schema', async () => {
  await withRunnerDatabases(async (createDatabase) => {
    const { pool, url } = await createDatabase();
    await applyThrough(pool, '0005_ticket_tag.sql');
    await runMigration(url, '0005_ticket_tag.sql');

    expect(await ledger(pool)).toEqual(FILES);
    await expectInstalled(pool, '0006_severity_matrix.sql', true);
    await expectInstalled(pool, '0007_sla_policy_timer.sql', true);
  });
}, 120_000);

it('refuses to adopt an unledgered 0007 schema even when it is complete', async () => {
  await withRunnerDatabases(async (createDatabase) => {
    const { pool, url } = await createDatabase();
    await applyThrough(pool, '0007_sla_policy_timer.sql');
    await recordThrough(pool, '0006_severity_matrix.sql');
    await pool.query('ALTER ROLE app_api BYPASSRLS NOINHERIT CREATEDB CREATEROLE REPLICATION');
    await expect(runMigration(url)).rejects.toThrow();
    const role = await pool.query(
      `SELECT rolinherit, rolsuper, rolbypassrls, rolcreatedb, rolcreaterole, rolreplication
       FROM pg_roles WHERE rolname = 'app_api'`,
    );
    expect(role.rows[0]).toEqual({
      rolinherit: true,
      rolsuper: false,
      rolbypassrls: false,
      rolcreatedb: false,
      rolcreaterole: false,
      rolreplication: false,
    });

    expect(await ledger(pool)).toEqual(FILES.filter((file) => file < '0007_sla_policy_timer.sql'));
    await expectInstalled(pool, '0007_sla_policy_timer.sql', true);
  });
}, 120_000);

it('adopts a proven pre-0003 database and applies the idempotency binding', async () => {
  await withRunnerDatabases(async (createDatabase) => {
    const { pool, url } = await createDatabase();
    await applyThrough(pool, '0002_app_api_role.sql');
    await runMigration(url, '0002_app_api_role.sql');

    expect(await ledger(pool)).toEqual(FILES);
    await expectInstalled(pool, '0003_command_idempotency_binding.sql', true);
    const oldConstraint = await pool.query(
      "SELECT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'command_idempotency_tenant_id_key_key')",
    );
    expect(Object.values(oldConstraint.rows[0])[0]).toBe(false);
  });
}, 120_000);

it('repairs an incomplete app_api role instead of adopting it', async () => {
  await withRunnerDatabases(async (createDatabase) => {
    const { pool, url } = await createDatabase();
    await applyThrough(pool, '0001_schema_v1.sql');
    await pool.query('CREATE ROLE app_api NOLOGIN');

    const result = await runMigration(url, '0001_schema_v1.sql');
    expect(result.stdout).toContain('applied 0002_app_api_role.sql');
    const privileges = await pool.query(
      "SELECT pg_has_role('app_api', 'app_user', 'MEMBER') AS member, has_schema_privilege('app_api', 'public', 'USAGE') AS usage",
    );
    expect(privileges.rows[0]).toEqual({ member: true, usage: true });
    expect(await ledger(pool)).toEqual(FILES);
  });
}, 120_000);

it('repairs privileged app_api attributes on every migration run', async () => {
  await withRunnerDatabases(async (createDatabase) => {
    const { pool, url } = await createDatabase();
    await applyThrough(pool, '0002_app_api_role.sql');
    await runMigration(url, '0002_app_api_role.sql');

    for (const attributes of [
      'BYPASSRLS',
      'SUPERUSER',
      'NOINHERIT',
      'CREATEDB CREATEROLE REPLICATION',
    ]) {
      await pool.query(`ALTER ROLE app_api ${attributes}`);
      await runMigration(url);
      const role = await pool.query(
        `SELECT rolinherit, rolsuper, rolbypassrls, rolcreatedb, rolcreaterole, rolreplication
         FROM pg_roles WHERE rolname = 'app_api'`,
      );
      expect(role.rows[0]).toEqual({
        rolinherit: true,
        rolsuper: false,
        rolbypassrls: false,
        rolcreatedb: false,
        rolcreaterole: false,
        rolreplication: false,
      });
    }
    expect(await ledger(pool)).toEqual(FILES);
  });
}, 120_000);

it('takes back the CREATE it lent to app_router when a step before the files fails', async () => {
  await withRunnerDatabases(async (createDatabase) => {
    const { pool, url } = await createDatabase();
    await pool.query('CREATE TABLE schema_migration (other integer)'); // the ledger read then fails
    await expect(runMigration(url)).rejects.toThrow();
    const lent = await pool.query(
      "SELECT has_schema_privilege('app_router', 'public', 'CREATE') AS lent",
    );
    expect(lent.rows[0].lent).toBe(false);
  });
}, 120_000);

it('takes back a CREATE left behind by an older run when it starts', async () => {
  await withRunnerDatabases(async (createDatabase) => {
    const { pool, url } = await createDatabase();
    await runMigration(url);
    await pool.query('GRANT CREATE ON SCHEMA public TO app_router');
    await runMigration(url);
    const lent = await pool.query(
      "SELECT has_schema_privilege('app_router', 'public', 'CREATE') AS lent",
    );
    expect(lent.rows[0].lent).toBe(false);
  });
}, 120_000);

it('leaves no CREATE lent when the run is killed in the middle of a file', async () => {
  await withRunnerDatabases(async (createDatabase) => {
    const { pool, url } = await createDatabase();
    await applyThrough(pool, '0008_ai_suggestion.sql');
    await recordThrough(pool, '0008_ai_suggestion.sql');
    const holder = new Client({ connectionString: url });
    await holder.connect();
    const child = spawn('pnpm', ['tsx', 'scripts/migrate.ts'], {
      cwd: ROOT,
      detached: true,
      stdio: 'ignore',
      env: { ...process.env, MIGRATION_DATABASE_URL: url, MIGRATION_ADOPT_THROUGH: '' },
    });
    const exited = new Promise((resolve) => child.once('exit', resolve));
    try {
      await holder.query('BEGIN');
      await holder.query('LOCK TABLE person IN ACCESS EXCLUSIVE MODE'); // 0009 waits on it
      let waiting = 0;
      for (let attempt = 0; attempt < 150 && waiting === 0; attempt += 1) {
        await new Promise((resolve) => setTimeout(resolve, 200));
        waiting = (
          await pool.query(
            `SELECT count(*)::int AS n FROM pg_stat_activity
             WHERE datname = current_database() AND wait_event_type = 'Lock'`,
          )
        ).rows[0].n;
      }
      expect(waiting).toBeGreaterThan(0);
      process.kill(-(child.pid ?? 0), 'SIGKILL'); // no catch block and no cleanup can run
      await exited;
    } finally {
      await holder.query('ROLLBACK');
      await holder.end();
    }
    for (let attempt = 0; attempt < 50; attempt += 1) {
      const left = await pool.query(
        "SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname = current_database() AND pid <> pg_backend_pid() AND state <> 'idle'",
      );
      if (left.rows[0].n === 0) break;
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
    const lent = await pool.query(
      "SELECT has_schema_privilege('app_router', 'public', 'CREATE') AS lent",
    );
    expect(lent.rows[0].lent).toBe(false);
  });
}, 180_000);

it('refuses to ledger incomplete migration artifacts', async () => {
  await withRunnerDatabases(async (createDatabase) => {
    const partials: Array<{ file: string; prepare: (pool: Pool) => Promise<void> }> = [
      {
        file: '0001_schema_v1.sql',
        prepare: async (pool) => {
          await pool.query('CREATE TABLE tenant (id uuid PRIMARY KEY)');
        },
      },
      {
        file: '0001_schema_v1.sql',
        prepare: async (pool) => {
          await applyThrough(pool, '0001_schema_v1.sql');
          await pool.query('REVOKE EXECUTE ON FUNCTION auth_lookup(text) FROM app_user');
        },
      },
      {
        file: '0003_command_idempotency_binding.sql',
        prepare: async (pool) => {
          await applyThrough(pool, '0002_app_api_role.sql');
          await pool.query(`
            ALTER TABLE command_idempotency ADD COLUMN login_id uuid;
            ALTER TABLE command_idempotency DROP CONSTRAINT command_idempotency_tenant_id_key_key;
            ALTER TABLE command_idempotency ADD CONSTRAINT command_idempotency_tenant_login_key_key
              UNIQUE (tenant_id, login_id, key);
          `);
        },
      },
      {
        file: '0004_cancel_time.sql',
        prepare: async (pool) => {
          await applyThrough(pool, '0003_command_idempotency_binding.sql');
          await pool.query('ALTER TABLE ticket ADD COLUMN cancelled_at text');
        },
      },
      {
        file: '0006_severity_matrix.sql',
        prepare: async (pool) => {
          await applyThrough(pool, '0005_ticket_tag.sql');
          await pool.query(
            "ALTER TABLE ticket ADD CONSTRAINT ticket_severity_check CHECK (severity IN ('S1', 'S2', 'S3', 'S4'))",
          );
          await recordThrough(pool, '0005_ticket_tag.sql');
        },
      },
      {
        file: '0006_severity_matrix.sql',
        prepare: async (pool) => {
          await applyThrough(pool, '0005_ticket_tag.sql');
          await pool.query(`
            ALTER TABLE ticket ADD CONSTRAINT ticket_severity_check
              CHECK (severity IN ('S1', 'S2', 'S3', 'S4'));
            ALTER TABLE ticket ALTER COLUMN severity SET NOT NULL;
          `);
          await recordThrough(pool, '0005_ticket_tag.sql');
        },
      },
      {
        file: '0005_ticket_tag.sql',
        prepare: async (pool) => {
          await applyThrough(pool, '0004_cancel_time.sql');
          await pool.query(
            'ALTER TABLE list_item ADD CONSTRAINT list_item_tenant_id_unique UNIQUE (tenant_id, id)',
          );
          await pool.query('CREATE TABLE ticket_tag (id uuid PRIMARY KEY)');
        },
      },
      {
        file: '0005_ticket_tag.sql',
        prepare: async (pool) => {
          await applyThrough(pool, '0005_ticket_tag.sql');
          await pool.query('REVOKE INSERT, UPDATE, DELETE ON ticket_tag FROM app_user');
          await recordThrough(pool, '0004_cancel_time.sql');
        },
      },
      ...(['INSERT', 'UPDATE', 'DELETE'] as const).map((privilege) => ({
        file: '0005_ticket_tag.sql',
        prepare: async (pool: Pool) => {
          await applyThrough(pool, '0005_ticket_tag.sql');
          await pool.query(`REVOKE ${privilege} ON ticket_tag FROM app_user`);
          await recordThrough(pool, '0004_cancel_time.sql');
        },
      })),
      {
        file: '0007_sla_policy_timer.sql',
        prepare: async (pool) => {
          await applyThrough(pool, '0006_severity_matrix.sql');
          await recordThrough(pool, '0006_severity_matrix.sql');
          await pool.query('CREATE TABLE sla_policy (id uuid PRIMARY KEY)');
        },
      },
      {
        file: '0007_sla_policy_timer.sql',
        prepare: async (pool) => {
          await applyThrough(pool, '0006_severity_matrix.sql');
          await recordThrough(pool, '0006_severity_matrix.sql');
          await pool.query(`
            CREATE TABLE sla_policy (id uuid PRIMARY KEY, tenant_id uuid, severity text);
            CREATE TABLE sla_timer (id uuid PRIMARY KEY, tenant_id uuid, ticket_id uuid);
            CREATE FUNCTION tenants_with_sla_policies() RETURNS TABLE (tenant_id uuid)
            LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
              SELECT DISTINCT p.tenant_id FROM sla_policy p;
            $$;
          `);
        },
      },
    ];
    for (const partial of partials) {
      const { pool, url } = await createDatabase();
      await partial.prepare(pool);
      const baseline = partial.file <= '0005_ticket_tag.sql' ? partial.file : undefined;
      await expect(runMigration(url, baseline)).rejects.toThrow();
      expect(await ledger(pool)).not.toContain(partial.file);
    }
  });
}, 300_000);

it('fault injection before every ledger write leaves neither artifacts nor a ledger row', async () => {
  await withRunnerDatabases(async (createDatabase) => {
    for (const file of FILES) {
      const { pool, url } = await createDatabase();
      await pool.query(
        'CREATE TABLE schema_migration (filename text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())',
      );
      await pool.query(
        `CREATE FUNCTION fail_before_ledger() RETURNS trigger LANGUAGE plpgsql AS $$
         BEGIN
           IF NEW.filename = '${file}' THEN RAISE EXCEPTION 'injected-before-ledger';
           END IF;
           RETURN NEW;
         END $$;
         CREATE TRIGGER fail_before_ledger BEFORE INSERT ON schema_migration
         FOR EACH ROW EXECUTE FUNCTION fail_before_ledger()`,
      );

      await expect(runMigration(url)).rejects.toThrow(/injected-before-ledger/);
      await expectInstalled(pool, file, false);
      const recorded = await pool.query(
        'SELECT count(*)::int AS n FROM schema_migration WHERE filename = $1',
        [file],
      );
      expect(recorded.rows[0].n).toBe(0);
    }
  });
  // One database per migration, each running every migration before it: the cost grows with the square of the
  // migration count. At 31 migrations it ran ~120 s in CI and timed out on main (20 Dec, 1604db0); same budget as
  // the partial-migration sweep above.
}, 300_000);

it('preserves the migration error when rollback also fails', async () => {
  const migrationError = new Error('injected-migration-failure');
  let rollbackAttempts = 0;
  const pool = {
    query: async (sql: string) => {
      if (sql === 'ROLLBACK') {
        rollbackAttempts += 1;
        throw new Error('injected-rollback-failure');
      }
      if (sql.includes('CREATE EXTENSION')) throw migrationError;
      return { rows: [], rowCount: 0 };
    },
  } as unknown as Pool;
  await expect(applyAppMigrations(pool, ['0001_schema_v1.sql'], MIGRATIONS)).rejects.toBe(
    migrationError,
  );
  expect(rollbackAttempts).toBe(1);
});

it('preserves a database connection failure during cleanup', async () => {
  await expect(runMigration('postgresql://postgres:postgres@127.0.0.1:1/postgres')).rejects.toThrow(
    /ECONNREFUSED/,
  );
}, 10_000);

const APP_API_CLEAN = {
  rolinherit: true,
  rolsuper: false,
  rolbypassrls: false,
  rolcreatedb: false,
  rolcreaterole: false,
  rolreplication: false,
};
const TENANT = '60000000-0000-0000-0000-000000000001';
const MACHINE = '60000000-0000-0000-0000-000000000008';

/** A database at 0007 with one tenant, one machine and one open `stopped` ticket per ref. */
async function databaseAt0007(pool: Pool, refs: string[]): Promise<void> {
  await applyThrough(pool, '0007_sla_policy_timer.sql');
  await recordThrough(pool, '0007_sla_policy_timer.sql');
  await pool.query("INSERT INTO tenant (id, slug, name) VALUES ($1, 'gate', 'Gate')", [TENANT]);
  await pool.query("INSERT INTO machine (id, tenant_id, code) VALUES ($1, $2, 'VC-1')", [
    MACHINE,
    TENANT,
  ]);
  for (const ref of refs)
    await pool.query(
      `INSERT INTO ticket (tenant_id, ref, kind, status, machine_id, problem, reported_at, severity)
       VALUES ($1, $2, 'stopped', 'open', $3, 'Spindle alarm', now(), 'S1')`,
      [TENANT, ref, MACHINE],
    );
}

it('stops the cutover with the list of duplicate breakdowns', async () => {
  await withRunnerDatabases(async (createDatabase) => {
    const { pool, url } = await createDatabase();
    await databaseAt0007(pool, ['BD-0001', 'BD-0002']);
    await expect(runMigration(url)).rejects.toThrow(/BD-0001, BD-0002/);
    expect(await ledger(pool)).not.toContain('0009_history_cannot_be_lost.sql');

    await pool.query("UPDATE ticket SET status = 'cancelled' WHERE ref = 'BD-0002'");
    await runMigration(url);
    expect(await ledger(pool)).toEqual(FILES);
  });
}, 120_000);

it('runs every migration as a non-superuser database owner', async () => {
  const container = await pgvectorContainer().start();
  const admin = new Pool({ connectionString: container.getConnectionUri(), max: 1 });
  try {
    await admin.query(
      `CREATE ROLE uptimo_master LOGIN CREATEROLE CREATEDB PASSWORD '${UPTIMO_MASTER_PASSWORD}'`,
    );
    await admin.query('CREATE DATABASE owned OWNER uptimo_master');
    const url = new URL(container.getConnectionUri());
    url.username = 'uptimo_master';
    url.password = UPTIMO_MASTER_PASSWORD;
    url.pathname = '/owned';
    await runMigration(url.toString());

    const pool = new Pool({ connectionString: url.toString(), max: 1 });
    try {
      expect(await ledger(pool)).toEqual(FILES);
      const router = await pool.query(
        `SELECT rolbypassrls, has_schema_privilege('app_router', 'public', 'CREATE') AS can_create,
                pg_has_role('uptimo_master', 'app_router', 'MEMBER') AS member
         FROM pg_roles WHERE rolname = 'app_router'`,
      );
      expect(router.rows[0]).toEqual({ rolbypassrls: false, can_create: false, member: true });
      const api = await pool.query(
        `SELECT rolinherit, rolsuper, rolbypassrls, rolcreatedb, rolcreaterole, rolreplication
         FROM pg_roles WHERE rolname = 'app_api'`,
      );
      expect(api.rows[0]).toEqual(APP_API_CLEAN);
      const purged = await pool.query(
        "SELECT audit_purge(now() - interval '4 years', 'agent-test') AS purged",
      );
      expect(Number(purged.rows[0].purged)).toBe(0);
      // The production revert path: 0014's revert, run as the same non-superuser owner, with row security forced.
      await pool.query(
        readFileSync(
          new URL('../migrations/down/0014_m4a_schema.down.sql', import.meta.url),
          'utf8',
        ),
      );
      await expectInstalled(pool, '0014_m4a_schema.sql', false);
      // The down file alone forgets its ledger row, so the runner applies 0014 again and does not sit pre-0014.
      expect(await ledger(pool)).not.toContain('0014_m4a_schema.sql');
      const forced = await pool.query(
        `SELECT relname FROM pg_class WHERE relname IN ('person', 'ticket', 'audit_log', 'sla_policy')
           AND NOT relforcerowsecurity`,
      );
      expect(forced.rows).toEqual([]);
      const reapplied = await runMigration(url.toString());
      expect(reapplied.stdout).toContain('applied 0014_m4a_schema.sql');
      await expectInstalled(pool, '0014_m4a_schema.sql', true);
    } finally {
      await endPool(pool);
    }
  } finally {
    await endPool(admin);
    await container.stop();
  }
}, 180_000);

it('stops the cutover while tags are unexported', async () => {
  await withRunnerDatabases(async (createDatabase) => {
    const { pool, url } = await createDatabase();
    await databaseAt0007(pool, ['BD-0001']);
    const item = await pool.query(
      "INSERT INTO list_item (tenant_id, list, code, label) VALUES ($1, 'tag', 'x', 'X') RETURNING id",
      [TENANT],
    );
    await pool.query(
      `INSERT INTO ticket_tag (tenant_id, ticket_id, item_id)
       SELECT $1, id, $2 FROM ticket WHERE ref = 'BD-0001'`,
      [TENANT, item.rows[0].id],
    );
    await expect(runMigration(url)).rejects.toThrow(/ticket_tag holds 1 rows/);
    await expect(
      runMigration(url, undefined, { PGOPTIONS: '-c uptimo.tags_exported=2' }),
    ).rejects.toThrow(/ticket_tag holds 1 rows/);
    await runMigration(url, undefined, { PGOPTIONS: '-c uptimo.tags_exported=1' });
    expect((await pool.query("SELECT to_regclass('public.ticket_tag') AS t")).rows[0].t).toBeNull();
  });
}, 180_000);

it('goes up, down and up again', async () => {
  await withRunnerDatabases(async (createDatabase) => {
    const { pool, url } = await createDatabase();
    await runMigration(url);
    const privilege = "SELECT has_table_privilege('app_user', 'ticket', 'DELETE') AS can_delete";
    const tags = "SELECT to_regclass('public.ticket_tag') IS NOT NULL AS exists";
    expect((await pool.query(privilege)).rows[0].can_delete).toBe(false);
    expect((await pool.query(tags)).rows[0].exists).toBe(false);
    await expectInstalled(pool, '0014_m4a_schema.sql', true);

    await revertBatch1(pool);
    await expectInstalled(pool, '0014_m4a_schema.sql', false);
    await pool.query(
      readFileSync(
        new URL('../migrations/down/0009_history_cannot_be_lost.down.sql', import.meta.url),
        'utf8',
      ),
    );
    await pool.query(
      "DELETE FROM schema_migration WHERE filename = '0009_history_cannot_be_lost.sql'",
    );
    expect((await pool.query(privilege)).rows[0].can_delete).toBe(true);
    expect((await pool.query(tags)).rows[0].exists).toBe(true);

    await runMigration(url);
    expect(await ledger(pool)).toEqual(FILES);
    expect((await pool.query(privilege)).rows[0].can_delete).toBe(false);
    expect((await pool.query(tags)).rows[0].exists).toBe(false);
    await expectInstalled(pool, '0014_m4a_schema.sql', true);
  });
}, 180_000);

it('a revert does not re-open a support grant that 0009 closed', async () => {
  await withRunnerDatabases(async (createDatabase) => {
    const { pool, url } = await createDatabase();
    await applyThrough(pool, '0008_ai_suggestion.sql');
    await recordThrough(pool, '0008_ai_suggestion.sql');
    await pool.query("INSERT INTO tenant (id, slug, name) VALUES ($1, 'grants', 'Grants')", [
      TENANT,
    ]);
    await pool.query(
      `INSERT INTO platform_access (tenant_id, platform_user, granted_by, expires_at, reason) VALUES
       ($1, 'open-ended', 'nimish', NULL, 'r'), ($1, 'far-future', 'nimish', now() + interval '1 year', 'r')`,
      [TENANT],
    );
    await runMigration(url);
    const live =
      'SELECT count(*)::int AS n FROM platform_access WHERE expires_at IS NULL OR expires_at > now()';
    expect((await pool.query(live)).rows[0].n).toBe(0);

    const grant = `SELECT has_table_privilege('app_user', 'platform_access', 'DELETE') AS a,
      has_table_privilege('app_user', 'import_batch', 'DELETE') AS b`;
    expect((await pool.query(grant)).rows[0]).toEqual({ a: false, b: false });

    await revertBatch1(pool);
    await pool.query(
      readFileSync(
        new URL('../migrations/down/0009_history_cannot_be_lost.down.sql', import.meta.url),
        'utf8',
      ),
    );
    expect((await pool.query(live)).rows[0].n).toBe(0);
    expect((await pool.query(grant)).rows[0]).toEqual({ a: true, b: true });
  });
}, 180_000);

it('withoutBypassGrant swaps exactly one statement', () => {
  const sql = readFileSync(new URL('0001_schema_v1.sql', MIGRATIONS), 'utf8');
  const out = withoutBypassGrant(sql);
  expect(out).not.toContain('ALTER ROLE app_router BYPASSRLS;');
  expect(out).toContain('NULL;');
  expect(out.length).toBe(sql.length - 'ALTER ROLE app_router BYPASSRLS;'.length + 'NULL;'.length);
  const message = /0001: expected exactly one ALTER ROLE app_router BYPASSRLS statement/;
  expect(() => withoutBypassGrant('SELECT 1;')).toThrow(message);
  expect(() =>
    withoutBypassGrant('ALTER ROLE app_router BYPASSRLS;\nALTER ROLE app_router BYPASSRLS;'),
  ).toThrow(message);
});

it('sets the app_api password from a SCRAM verifier, never from the plain text', async () => {
  const statement = appApiPasswordStatement('plain-secret-for-test');
  expect(statement).not.toContain('plain-secret-for-test');
  expect(statement).toMatch(/^ALTER ROLE app_api LOGIN PASSWORD 'SCRAM-SHA-256\$4096:[^']+'$/);
  expect(appApiPasswordStatement('plain-secret-for-test')).not.toBe(statement);
});

it('refuses an app_api password it cannot hash the way the server would', () => {
  expect(() => scramVerifier('pässword-for-test')).toThrow(/ASCII/);
});

it('still lets the app sign in with that password, and only that one', async () => {
  await withRunnerDatabases(async (createDatabase) => {
    const { pool, url } = await createDatabase();
    await runMigration(url, undefined, { APP_API_PASSWORD: 'plain-secret-for-test' });
    const as = (password: string) => {
      const login = new URL(url);
      login.username = 'app_api';
      login.password = password;
      return new Pool({ connectionString: login.toString(), max: 1 });
    };
    const ok = as('plain-secret-for-test');
    try {
      expect((await ok.query('SELECT 1 AS one')).rows[0]?.one).toBe(1);
    } finally {
      await endPool(ok);
    }
    const wrong = as('another-password');
    await expect(wrong.query('SELECT 1')).rejects.toThrow(/password authentication failed/);
    await endPool(wrong);
    expect(pool).toBeTruthy();
  });
}, 120_000);
