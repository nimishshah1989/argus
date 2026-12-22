-- Revert of 0120_ticket_pm_draft.sql (ADR 0276).
-- destructive-approved: drops `ticket.pm_draft`, the unfinished PM reports of open PM jobs.
-- backup: snapshot first (RDS: aws rds create-db-snapshot; elsewhere pg_dump -Fc); the snapshot is the only way back
--   to the drafts.
-- order: put back the server build from before 0120 first; the build that ships with it reads this column.
BEGIN;
SET LOCAL lock_timeout = '5s';

ALTER TABLE ticket DROP COLUMN IF EXISTS pm_draft;

DO $$
BEGIN
  IF to_regclass('public.schema_migration') IS NOT NULL THEN
    DELETE FROM schema_migration WHERE filename = '0120_ticket_pm_draft.sql';
  END IF;
END $$;
COMMIT;
