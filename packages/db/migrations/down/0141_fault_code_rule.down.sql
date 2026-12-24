-- Revert of 0141_fault_code_rule.sql (ADR 0331).
-- destructive-approved: drops every word rule a plant approved or rejected, and who decided.
-- backup: snapshot first (RDS: aws rds create-db-snapshot; elsewhere pg_dump -Fc); the snapshot is the only way back.
-- order: put back the server build from before 0141 first; the build that ships with it reads this table.
BEGIN;
SET LOCAL lock_timeout = '5s';

DROP TABLE IF EXISTS fault_code_rule;

DO $$
BEGIN
  IF to_regclass('public.schema_migration') IS NOT NULL THEN
    DELETE FROM schema_migration WHERE filename = '0141_fault_code_rule.sql';
  END IF;
END $$;
COMMIT;
