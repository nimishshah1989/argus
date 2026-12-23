-- Revert of 0135_pm_occurrence_requests.sql (ADR 0316).
-- destructive-approved: drops `pm_occurrence.requests`, every request production wrote on a PM and maintenance's
--   answers.
-- backup: snapshot first (RDS: aws rds create-db-snapshot; elsewhere pg_dump -Fc); the snapshot is the only way back
--   to them.
-- order: put back the server build from before 0135 first; the build that ships with it reads this column.
BEGIN;
SET LOCAL lock_timeout = '5s';

DROP TRIGGER IF EXISTS person_erased_scrubs_pm_requests ON person;
DROP FUNCTION IF EXISTS person_erased_scrub_pm_requests();
DROP POLICY IF EXISTS router_definer ON pm_occurrence;
REVOKE ALL (tenant_id, requests, updated_at) ON pm_occurrence FROM app_router;
ALTER TABLE pm_occurrence DROP COLUMN IF EXISTS requests;

DO $$
BEGIN
  IF to_regclass('public.schema_migration') IS NOT NULL THEN
    DELETE FROM schema_migration WHERE filename = '0135_pm_occurrence_requests.sql';
  END IF;
END $$;
COMMIT;
