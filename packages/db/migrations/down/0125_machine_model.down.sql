-- Revert of 0125_machine_model.sql (ADR 0280).
-- destructive-approved: drops `machine_model`, every model's confirmed maker specs.
-- backup: snapshot first (RDS: aws rds create-db-snapshot; elsewhere pg_dump -Fc); the snapshot is the only way back
--   to the specs people confirmed.
-- order: put back the server build from before 0125 first; the build that ships with it reads this table.
BEGIN;
SET LOCAL lock_timeout = '5s';

DROP TABLE machine_model;

DO $$
BEGIN
  IF to_regclass('public.schema_migration') IS NOT NULL THEN
    DELETE FROM schema_migration WHERE filename = '0125_machine_model.sql';
  END IF;
END $$;
COMMIT;
