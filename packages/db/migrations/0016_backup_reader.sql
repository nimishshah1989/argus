-- Migration 0016: a read-only role for the weekly dump (infra/instance/dump.sh, infra/RESILIENCE.md).
-- Every table has FORCE ROW LEVEL SECURITY, and the RDS master login can neither bypass it nor be given BYPASSRLS, so
-- every weekly dump since 16 Nov stopped before writing anything. The dump now runs `pg_dump --role=app_backup
-- --enable-row-security`: this role sees every row through one SELECT-only policy per table, and nothing else.
-- app_backup has no login and is granted only to the migrating login (the RDS master), which already owns every
-- table; app_api, app_user and app_router are not members, so no request can read across plants through it.
-- A table added later must get the same policy and grant (see the end of this file); the dump refuses to run while
-- one lacks them, because pg_dump would write that table empty without an error (drill log, 13 Dec).
-- approved-by: the PR review on this file (thread "Make Argus survive server failures", 13 Dec). Additive: one role,
--   its grants and one SELECT policy per table; nothing is dropped, rewritten or revoked.
-- backup: none needed, no row is read or changed. Revert: packages/db/migrations/down/0016_backup_reader.down.sql.

-- A role of that name made by hand is used only if it has the same shape (no login, no bypass, no member but this
-- login, and itself a member of no role, so it cannot inherit write rights), so the grants below never reach a login
-- or an app role. (On a shared test server another database of this schema made it already.)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_backup') THEN
    CREATE ROLE app_backup NOLOGIN;
  ELSIF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_backup' AND (rolcanlogin OR rolbypassrls OR rolsuper))
     OR EXISTS (SELECT 1 FROM pg_auth_members m WHERE m.member = 'app_backup'::regrole)
     OR EXISTS (SELECT 1 FROM pg_auth_members m JOIN pg_roles r ON r.oid = m.member
                WHERE m.roleid = 'app_backup'::regrole AND r.rolname <> current_user) THEN
    RAISE EXCEPTION 'app_backup already exists with a login, bypass, other members or memberships: inspect it before migrating';
  END IF;
  EXECUTE format('GRANT app_backup TO %I', current_user);
END $$;

GRANT USAGE ON SCHEMA public TO app_backup;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO app_backup;
GRANT SELECT ON ALL SEQUENCES IN SCHEMA public TO app_backup;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO app_backup;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON SEQUENCES TO app_backup;

DO $$
DECLARE
  t record;
BEGIN
  FOR t IN
    SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p') AND c.relrowsecurity
    ORDER BY c.relname
  LOOP
    EXECUTE format('CREATE POLICY backup_read ON public.%I FOR SELECT TO app_backup USING (true)', t.relname);
  END LOOP;
END $$;

-- For the next migration that adds a row-secured table, copy these two lines:
--   GRANT SELECT ON <table> TO app_backup;
--   CREATE POLICY backup_read ON <table> FOR SELECT TO app_backup USING (true);
