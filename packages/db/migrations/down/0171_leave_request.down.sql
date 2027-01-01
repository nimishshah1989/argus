-- Revert of 0171_leave_request.sql (ADR 0431).
-- destructive-approved: drops every leave request and its sign-off trail. The leave types and approval steps settings
--   stay in `setting`.
-- backup: snapshot first (RDS: aws rds create-db-snapshot; elsewhere pg_dump -Fc); the snapshot is the only way back.
-- order: put back the server build from before 0171 first; the build that ships with it reads this table.
BEGIN;
SET LOCAL lock_timeout = '5s';

DROP TRIGGER IF EXISTS person_erased_scrubs_leave ON person;
DROP FUNCTION IF EXISTS person_erased_scrub_leave();
DROP TABLE IF EXISTS leave_request;

DO $$
BEGIN
  IF to_regclass('public.schema_migration') IS NOT NULL THEN
    DELETE FROM schema_migration WHERE filename = '0171_leave_request.sql';
  END IF;
END $$;
COMMIT;
