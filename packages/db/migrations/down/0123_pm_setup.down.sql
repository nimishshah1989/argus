-- Revert of 0123_pm_setup.sql (ADR 0278, second addendum).
-- destructive-approved: drops which PM types a bigger PM covers, why machines were left out of a type, and which full
--   PMs keep planning themselves. The types, the plans and every planned date stay.
-- backup: snapshot first (RDS: aws rds create-db-snapshot; elsewhere pg_dump -Fc).
-- order: put back the server build from before 0123 first; the build that ships with it reads these columns.
BEGIN;
SET LOCAL lock_timeout = '5s';

ALTER TABLE pm_plan DROP COLUMN starts_on;
ALTER TABLE pm_plan DROP COLUMN off_reason;
ALTER TABLE pm_type DROP COLUMN covered_by_bigger;

DO $$
BEGIN
  IF to_regclass('public.schema_migration') IS NOT NULL THEN
    DELETE FROM schema_migration WHERE filename = '0123_pm_setup.sql';
  END IF;
END $$;
COMMIT;
