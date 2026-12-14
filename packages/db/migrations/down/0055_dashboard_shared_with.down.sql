-- Revert of 0055_dashboard_shared_with.sql (ADR 0121). Run it before the revert of 0017, which drops the table.
-- destructive-approved: drops `dashboard.shared_with` (every share of a dashboard with a role; the dashboards and
--   their cards stay), its two CHECKs and the `dashboard_shared_idx` index.
-- backup: snapshot first (RDS: aws rds create-db-snapshot; elsewhere pg_dump -Fc); the shares cannot be rebuilt from
--   anything else.
BEGIN;
SET LOCAL lock_timeout = '5s';

DROP INDEX IF EXISTS dashboard_shared_idx;
ALTER TABLE dashboard DROP CONSTRAINT IF EXISTS dashboard_share_is_personal;
ALTER TABLE dashboard DROP COLUMN IF EXISTS shared_with;

-- Forget the file in the runner's ledger, so the next run applies it again.
DO $$
BEGIN
  IF to_regclass('public.schema_migration') IS NOT NULL THEN
    DELETE FROM schema_migration WHERE filename = '0055_dashboard_shared_with.sql';
  END IF;
END $$;

COMMIT;
