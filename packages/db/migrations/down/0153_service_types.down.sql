-- Revert of 0153_service_types.sql (ADR 0343).
-- destructive-approved: drops every company's service types and, from each service line, its type, tenure in months,
--   contract link and not-renewing flag. The lines themselves, their dates, vendor, reference and notes stay.
-- backup: snapshot first (RDS: aws rds create-db-snapshot; elsewhere pg_dump -Fc); the snapshot is the only way back.
-- order: put back the server build from before 0153 first; the build that ships with it reads these columns.
BEGIN;
SET LOCAL lock_timeout = '5s';

ALTER TABLE asset_register
  DROP CONSTRAINT IF EXISTS asset_register_service_type_fk,
  DROP COLUMN IF EXISTS service_type_id,
  DROP COLUMN IF EXISTS months,
  DROP COLUMN IF EXISTS contract_id,
  DROP COLUMN IF EXISTS not_renewing;
DROP TABLE IF EXISTS service_type;

DO $$
BEGIN
  IF to_regclass('public.schema_migration') IS NOT NULL THEN
    DELETE FROM schema_migration WHERE filename = '0153_service_types.sql';
  END IF;
END $$;
COMMIT;
