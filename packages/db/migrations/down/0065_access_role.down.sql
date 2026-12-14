-- Revert of 0065_access_role.sql (ADR 0130).
-- destructive-approved: drops `access_role` (every plant-made role and every plant's changes to a built-in role) and
--   `login.access_role_id`. Every login falls back to the built-in capabilities of its `role`.
-- backup: snapshot first (RDS: aws rds create-db-snapshot; elsewhere pg_dump -Fc); the snapshot is the only way back
--   to a plant's own access map.
DROP TRIGGER login_access_role_check ON login;
DROP FUNCTION login_check_access_role();
DROP INDEX login_tenant_access_role_idx;
ALTER TABLE login DROP CONSTRAINT login_access_role_tenant_fk;
ALTER TABLE login DROP COLUMN access_role_id;
DROP TRIGGER access_role_base_check ON access_role;
DROP FUNCTION access_role_check_base();
DROP TABLE access_role;
