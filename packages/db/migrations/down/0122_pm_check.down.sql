-- Revert of 0122_pm_check.sql (ADR 0278).
-- destructive-approved: drops `pm_check` with every check ticked at a machine. The PM types, their plans and the plans'
--   last done days stay.
-- backup: snapshot first (RDS: aws rds create-db-snapshot; elsewhere pg_dump -Fc).
-- order: put back the server build from before 0122 first; the build that ships with it reads this table.
BEGIN;
SET LOCAL lock_timeout = '5s';

DROP TABLE pm_check;

DO $$
BEGIN
  IF to_regclass('public.schema_migration') IS NOT NULL THEN
    DELETE FROM schema_migration WHERE filename = '0122_pm_check.sql';
  END IF;
END $$;
COMMIT;
