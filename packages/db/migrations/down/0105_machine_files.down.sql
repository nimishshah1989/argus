-- Revert of 0105_machine_files.sql (ADR 0222).
-- destructive-approved: drops `file.machine_id` and `file.removed_at`; documents uploaded on a machine page lose their
-- machine and removed ones come back as plain files.
-- backup: snapshot first (RDS: aws rds create-db-snapshot; elsewhere pg_dump -Fc) if any machine document was uploaded.
-- order: put back the server build from before 0105 first; the build that ships with it reads these columns.
BEGIN;
SET LOCAL lock_timeout = '5s';

DROP INDEX IF EXISTS file_machine_idx;
ALTER TABLE file DROP CONSTRAINT IF EXISTS file_machine_tenant_fk;
ALTER TABLE file DROP COLUMN removed_at;
ALTER TABLE file DROP COLUMN machine_id;

DO $$
BEGIN
  IF to_regclass('public.schema_migration') IS NOT NULL THEN
    DELETE FROM schema_migration WHERE filename = '0105_machine_files.sql';
  END IF;
END $$;
COMMIT;
