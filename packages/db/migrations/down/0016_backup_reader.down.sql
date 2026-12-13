-- Revert of 0016_backup_reader.sql. Removes the dump's read-only role; the weekly dump stops again until it is back.
-- destructive-approved: drops policies and one NOLOGIN role only; no data.
-- backup: none needed, no row is read or changed.
BEGIN;
DO $$
DECLARE
  t record;
BEGIN
  FOR t IN
    SELECT c.relname FROM pg_policy p JOIN pg_class c ON c.oid = p.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND p.polname = 'backup_read' AND 'app_backup'::regrole::oid = ANY (p.polroles)
  LOOP
    EXECUTE format('DROP POLICY backup_read ON public.%I', t.relname);
  END LOOP;
END $$;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE SELECT ON TABLES FROM app_backup;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE SELECT ON SEQUENCES FROM app_backup;
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM app_backup;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM app_backup;
REVOKE USAGE ON SCHEMA public FROM app_backup;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'pgboss') THEN
    EXECUTE 'ALTER DEFAULT PRIVILEGES IN SCHEMA pgboss REVOKE SELECT ON TABLES FROM app_backup';
    EXECUTE 'REVOKE ALL ON ALL TABLES IN SCHEMA pgboss FROM app_backup';
    EXECUTE 'REVOKE ALL ON ALL SEQUENCES IN SCHEMA pgboss FROM app_backup';
    EXECUTE 'REVOKE USAGE ON SCHEMA pgboss FROM app_backup';
  END IF;
END $$;
DROP ROLE app_backup;
DO $$
BEGIN
  IF to_regclass('public.schema_migration') IS NOT NULL THEN
    DELETE FROM schema_migration WHERE filename = '0016_backup_reader.sql';
  END IF;
END $$;
COMMIT;
