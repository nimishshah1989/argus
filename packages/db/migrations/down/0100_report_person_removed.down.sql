-- Revert of 0100_report_person_removed.sql (ADR 0214).
-- destructive-approved: drops `breakdown_report_person.removed_at`; a name an edit took off a report comes back on it.
-- backup: snapshot first (RDS: aws rds create-db-snapshot; elsewhere pg_dump -Fc) if any report was edited.
-- order: put back the server build from before 0100 first; the build that ships with it reads this column.
BEGIN;
SET LOCAL lock_timeout = '5s';

ALTER TABLE breakdown_report_person DROP COLUMN removed_at;

DO $$
BEGIN
  IF to_regclass('public.schema_migration') IS NOT NULL THEN
    DELETE FROM schema_migration WHERE filename = '0100_report_person_removed.sql';
  END IF;
END $$;
COMMIT;
