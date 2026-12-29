-- Revert of 0150_floor_phones.sql (ADR 0340).
-- destructive-approved: drops every linked phone, the whole Floor Mode log with HR's notes, and the code keys.
-- backup: snapshot first (RDS: aws rds create-db-snapshot; elsewhere pg_dump -Fc); the snapshot is the only way back.
-- order: put back the server build from before 0150 first; the build that ships with it reads these tables.
BEGIN;
SET LOCAL lock_timeout = '5s';

DROP TRIGGER IF EXISTS person_erased_scrubs_floor_log ON person;
DROP FUNCTION IF EXISTS person_erased_scrub_floor_log();
DROP TABLE IF EXISTS floor_key;
DROP TABLE IF EXISTS floor_log;
DROP TABLE IF EXISTS floor_phone;

DO $$
BEGIN
  IF to_regclass('public.schema_migration') IS NOT NULL THEN
    DELETE FROM schema_migration WHERE filename = '0150_floor_phones.sql';
  END IF;
END $$;
COMMIT;
