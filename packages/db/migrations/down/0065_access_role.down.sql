-- Revert of 0065_access_role.sql (ADR 0130).
-- destructive-approved: drops `access_role` (every plant-made role and every plant's changes to a built-in role) and
--   `login.access_role_id`. Every login falls back to the built-in capabilities of its `role`.
-- backup: snapshot first (RDS: aws rds create-db-snapshot; elsewhere pg_dump -Fc); the snapshot is the only way back
--   to a plant's own access map.
-- order: put back the server build from before 0065 first. The build that ships with 0065 reads `access_role` and
--   `login.access_role_id` on every sign-in, so running this under it stops every sign-in.
BEGIN;
SET LOCAL lock_timeout = '5s';

DROP TRIGGER login_access_role_check ON login;
DROP FUNCTION login_check_access_role();
DROP INDEX login_tenant_access_role_idx;
ALTER TABLE login DROP CONSTRAINT login_access_role_tenant_fk;
ALTER TABLE login DROP COLUMN access_role_id;
DROP TRIGGER access_role_base_check ON access_role;
DROP FUNCTION access_role_check_base();
DROP TABLE access_role;

DO $$
BEGIN
  IF to_regclass('public.schema_migration') IS NOT NULL THEN
    DELETE FROM schema_migration WHERE filename = '0065_access_role.sql';
  END IF;
END $$;
COMMIT;
