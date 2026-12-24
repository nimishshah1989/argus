-- Revert of 0140_fault_codes.sql (ADR 0330).
-- destructive-approved: drops the part and fault codes on every breakdown report, including codes people confirmed.
-- backup: snapshot first (RDS: aws rds create-db-snapshot; elsewhere pg_dump -Fc); the snapshot is the only way back
--   to the codes people confirmed. Codes the app read come back with `pnpm codes:read --apply`.
-- order: put back the server build from before 0140 first; the build that ships with it writes these columns.
BEGIN;
SET LOCAL lock_timeout = '5s';

DROP INDEX IF EXISTS breakdown_report_codes_idx;
DROP TRIGGER IF EXISTS report_codes_follow_words ON breakdown_report;
DROP FUNCTION IF EXISTS report_codes_follow_words();
ALTER TABLE breakdown_report
  DROP COLUMN IF EXISTS code_system,
  DROP COLUMN IF EXISTS code_part,
  DROP COLUMN IF EXISTS code_fault,
  DROP COLUMN IF EXISTS code_cause,
  DROP COLUMN IF EXISTS code_action,
  DROP COLUMN IF EXISTS code_source,
  DROP COLUMN IF EXISTS code_read_version,
  DROP COLUMN IF EXISTS code_suggested;

DO $$
BEGIN
  IF to_regclass('public.schema_migration') IS NOT NULL THEN
    DELETE FROM schema_migration WHERE filename = '0140_fault_codes.sql';
  END IF;
END $$;
COMMIT;
