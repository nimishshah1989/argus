-- Revert of 0095_emergency.sql (ADR 0185).
-- destructive-approved: drops `emergency`, the record of every emergency raised (who pressed, who was alerted, who
--   responded, how it was closed).
-- backup: snapshot first (RDS: aws rds create-db-snapshot; elsewhere pg_dump -Fc); the snapshot is the only way back
--   to the emergency log.
-- order: put back the server build from before 0095 first; the build that ships with it reads this table.
BEGIN;
SET LOCAL lock_timeout = '5s';

DROP TRIGGER person_erased_scrubs_emergency ON person;
DROP FUNCTION person_erased_scrub_emergency();
DROP TABLE emergency;

DO $$
BEGIN
  IF to_regclass('public.schema_migration') IS NOT NULL THEN
    DELETE FROM schema_migration WHERE filename = '0095_emergency.sql';
  END IF;
END $$;
COMMIT;
