-- Revert of 0030_pm_occurrence_sheet_facts.sql (ADR 0099).
-- destructive-approved: drops `pm_occurrence.target_on`, `machine_shift` and `routine`; the PM Plan sheet prints those
--   columns blank again until `pnpm pm:dates` is run after a re-apply.
-- backup: snapshot first (RDS: aws rds create-db-snapshot; elsewhere pg_dump -Fc) if the dates were loaded.
-- order: put back the server build from before 0030 first; the build that ships with it reads these columns.
BEGIN;
SET LOCAL lock_timeout = '5s';

ALTER TABLE pm_occurrence DROP COLUMN target_on, DROP COLUMN machine_shift, DROP COLUMN routine;

DO $$
BEGIN
  IF to_regclass('public.schema_migration') IS NOT NULL THEN
    DELETE FROM schema_migration WHERE filename = '0030_pm_occurrence_sheet_facts.sql';
  END IF;
END $$;
COMMIT;
