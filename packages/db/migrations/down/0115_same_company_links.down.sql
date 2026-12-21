-- Revert of 0115_same_company_links.sql (ADR 0247): drops the two company-naming keys; the one-column keys stay.
-- backup: none needed, no row changes (a snapshot first is still the safe habit: aws rds create-db-snapshot).
-- order: any server build runs with or without 0115; nothing reads these constraints.
BEGIN;
SET LOCAL lock_timeout = '5s';

ALTER TABLE asset_register DROP CONSTRAINT IF EXISTS asset_register_owner_tenant_fk;
ALTER TABLE intervention DROP CONSTRAINT IF EXISTS intervention_decider_tenant_fk;

DO $$
BEGIN
  IF to_regclass('public.schema_migration') IS NOT NULL THEN
    DELETE FROM schema_migration WHERE filename = '0115_same_company_links.sql';
  END IF;
END $$;
COMMIT;
