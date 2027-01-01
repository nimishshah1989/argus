-- Revert of 0170_travel_claims.sql (ADR 0420).
-- destructive-approved: drops every travel claim and trip.
-- backup: snapshot first (RDS: aws rds create-db-snapshot; elsewhere pg_dump -Fc); the snapshot is the only way back.
-- order: put back the server build from before 0170 first; the build that ships with it reads these tables.
BEGIN;
SET LOCAL lock_timeout = '5s';

DROP TABLE IF EXISTS travel_trip;
DROP TABLE IF EXISTS travel_claim;

DO $$
BEGIN
  IF to_regclass('public.schema_migration') IS NOT NULL THEN
    DELETE FROM schema_migration WHERE filename = '0170_travel_claims.sql';
  END IF;
END $$;
COMMIT;
