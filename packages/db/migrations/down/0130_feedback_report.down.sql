-- Revert of 0130_feedback_report.sql (ADR 0285).
-- destructive-approved: drops `feedback_report`, every report from inside the app, sent or not.
-- backup: snapshot first (RDS: aws rds create-db-snapshot; elsewhere pg_dump -Fc). Sent reports are also issues in
--   the team's GitHub repository; unsent ones exist only here.
-- order: put back the server build from before 0130 first; the build that ships with it reads this table.
BEGIN;
SET LOCAL lock_timeout = '5s';

DROP TABLE feedback_report;

DO $$
BEGIN
  IF to_regclass('public.schema_migration') IS NOT NULL THEN
    DELETE FROM schema_migration WHERE filename = '0130_feedback_report.sql';
  END IF;
END $$;
COMMIT;
