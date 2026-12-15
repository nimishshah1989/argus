-- Revert of 0062_member_delivered.sql (ADR 0128).
-- destructive-approved: drops `thread_member.last_delivered_seq`; ticks show sent and read only. No message is lost.
-- backup: snapshot first (RDS: aws rds create-db-snapshot; elsewhere pg_dump -Fc) if the delivered marks matter.
-- order: put back the server build from before 0062 first. The build that ships with 0062 reads the column on every
--   chat read, so running this under it breaks Chat.
BEGIN;
SET LOCAL lock_timeout = '5s';

ALTER TABLE thread_member DROP COLUMN last_delivered_seq;

DO $$
BEGIN
  IF to_regclass('public.schema_migration') IS NOT NULL THEN
    DELETE FROM schema_migration WHERE filename = '0062_member_delivered.sql';
  END IF;
END $$;
COMMIT;
