-- Revert of 0121_pm_type.sql (ADR 0278).
-- destructive-approved: drops `pm_type` with every PM type, and each machine's rows, dates and people of those types.
--   The full PM's plans and dates (rows with no type) are untouched; the jobs already raised stay as tickets.
-- backup: snapshot first (RDS: aws rds create-db-snapshot; elsewhere pg_dump -Fc).
-- order: put back the server build from before 0121 first; the build that ships with it reads this table.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL row_security = off;
ALTER TABLE pm_plan NO FORCE ROW LEVEL SECURITY;
ALTER TABLE pm_occurrence NO FORCE ROW LEVEL SECURITY;
ALTER TABLE pm_assignment NO FORCE ROW LEVEL SECURITY;

DELETE FROM pm_assignment WHERE pm_occurrence_id IN (
  SELECT o.id FROM pm_occurrence o JOIN pm_plan p ON p.id = o.pm_plan_id WHERE p.pm_type_id IS NOT NULL);
DELETE FROM pm_occurrence WHERE pm_plan_id IN (SELECT id FROM pm_plan WHERE pm_type_id IS NOT NULL);
DELETE FROM pm_plan WHERE pm_type_id IS NOT NULL;

DROP INDEX pm_plan_machine_type_unique;
ALTER TABLE pm_plan DROP CONSTRAINT pm_plan_type_machine_check;
ALTER TABLE pm_plan DROP CONSTRAINT pm_plan_type_tenant_fk;
ALTER TABLE pm_plan DROP COLUMN standard_minutes;
ALTER TABLE pm_plan DROP COLUMN pm_type_id;
DROP TABLE pm_type;

ALTER TABLE pm_plan FORCE ROW LEVEL SECURITY;
ALTER TABLE pm_occurrence FORCE ROW LEVEL SECURITY;
ALTER TABLE pm_assignment FORCE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF to_regclass('public.schema_migration') IS NOT NULL THEN
    DELETE FROM schema_migration WHERE filename = '0121_pm_type.sql';
  END IF;
END $$;
COMMIT;
