-- Revert of 0061_thread_announce.sql (ADR 0127).
-- destructive-approved: drops `thread.announce`; every announcement room becomes an ordinary room where anyone in it
--   can post again. No message is lost.
-- backup: snapshot first (RDS: aws rds create-db-snapshot; elsewhere pg_dump -Fc); the snapshot is the only way back
--   to which rooms were announcement-only.
-- order: put back the server build from before 0061 first. The build that ships with 0061 reads `thread.announce` on
--   every chat read, so running this under it breaks Chat.
BEGIN;
SET LOCAL lock_timeout = '5s';

ALTER TABLE thread DROP COLUMN announce;

DO $$
BEGIN
  IF to_regclass('public.schema_migration') IS NOT NULL THEN
    DELETE FROM schema_migration WHERE filename = '0061_thread_announce.sql';
  END IF;
END $$;
COMMIT;
