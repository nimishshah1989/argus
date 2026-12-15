-- Migration 0065: the access map (ADR 0130). One table, `access_role`, and one column, `login.access_role_id`.
-- A row is either a role the plant made itself (`system = false`: a name, the built-in role it works like, and the
-- capabilities it holds) or the plant's own version of a built-in role (`system = true`, `key` = that role). A plant
-- that has changed nothing has no rows: the built-in capabilities live in code (packages/domain, DEFAULT_GRANTS), so
-- no data is seeded and a new plant needs no setup step. `login.role` stays the built-in role a login works like;
-- `login.access_role_id` names the plant-made role when it has one.
-- approved-by: ADR 0130 and the PR review on this file (thread "Let admins set who sees what", 14 Dec). Additive: one
--   table, one nullable column, two triggers (login_access_role_check, access_role_base_check); no row is read,
--   rewritten or removed.
-- backup: none needed, no existing row changes. Revert: packages/db/migrations/down/0065_access_role.down.sql.

CREATE TABLE access_role (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  key text NOT NULL,
  name text NOT NULL,
  base text NOT NULL,
  system boolean NOT NULL DEFAULT false,
  capabilities text[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT access_role_base_check
    CHECK (base IN ('operator', 'technician', 'supervisor', 'head', 'plant_head', 'admin', 'board')),
  CONSTRAINT access_role_key_check CHECK (key ~ '^[a-z][a-z0-9_]{0,39}$'),
  CONSTRAINT access_role_name_check CHECK (length(btrim(name)) BETWEEN 1 AND 60),
  -- the plant's version of a built-in role is keyed by that role
  CONSTRAINT access_role_system_check CHECK (NOT system OR key = base),
  -- a plant-made role may not take a built-in role's key
  CONSTRAINT access_role_custom_key_check CHECK (
    system OR key NOT IN ('operator', 'technician', 'supervisor', 'head', 'plant_head', 'admin', 'board')
  ),
  CONSTRAINT access_role_tenant_key_unique UNIQUE (tenant_id, key),
  CONSTRAINT access_role_tenant_id_unique UNIQUE (tenant_id, id)
);
CREATE UNIQUE INDEX access_role_tenant_name_unique ON access_role (tenant_id, lower(btrim(name)));

ALTER TABLE access_role ENABLE ROW LEVEL SECURITY;
ALTER TABLE access_role FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON access_role
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
GRANT SELECT, INSERT, UPDATE, DELETE ON access_role TO app_user;
GRANT SELECT ON access_role TO app_backup;
CREATE POLICY backup_read ON access_role FOR SELECT TO app_backup USING (true);

-- A login points at a plant-made role of its own plant only: the composite key carries `tenant_id`, so another
-- plant's role id cannot resolve. A role in use cannot be removed.
ALTER TABLE login ADD COLUMN access_role_id uuid;
ALTER TABLE login ADD CONSTRAINT login_access_role_tenant_fk
  FOREIGN KEY (tenant_id, access_role_id) REFERENCES access_role (tenant_id, id) ON DELETE RESTRICT;
CREATE INDEX login_tenant_access_role_idx ON login (tenant_id, access_role_id) WHERE access_role_id IS NOT NULL;

-- A login with a plant-made role works like that role's built-in base, so `login.role` must say the same; and only a
-- plant-made role is pointed at (a built-in one is `login.role` itself). Invoker rights, tenant stated in the query.
CREATE FUNCTION login_check_access_role() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER AS $$
BEGIN
  IF NEW.access_role_id IS NULL THEN
    RETURN NEW;
  END IF;
  -- FOR SHARE: a change to that role's base, made at the same moment, waits for this login and then sees it.
  PERFORM 1 FROM access_role r
    WHERE r.tenant_id = NEW.tenant_id AND r.id = NEW.access_role_id AND NOT r.system AND r.base = NEW.role
    FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'login: access_role_id must name a role of this plant whose base is "%"', NEW.role
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER login_access_role_check BEFORE INSERT OR UPDATE OF role, access_role_id ON login
  FOR EACH ROW EXECUTE FUNCTION login_check_access_role();

-- The other side of the same rule: while a login holds a role, its base cannot change and it cannot be turned into
-- a built-in role's row (`system`, `key`).
CREATE FUNCTION access_role_check_base() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER AS $$
BEGIN
  IF (NEW.base IS DISTINCT FROM OLD.base OR NEW.system IS DISTINCT FROM OLD.system OR NEW.key IS DISTINCT FROM OLD.key)
    AND EXISTS (
    SELECT 1 FROM login l WHERE l.tenant_id = OLD.tenant_id AND l.access_role_id = OLD.id
  ) THEN
    RAISE EXCEPTION 'access_role: the base, key and kind of a role in use cannot change' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER access_role_base_check BEFORE UPDATE OF base, system, key ON access_role
  FOR EACH ROW EXECUTE FUNCTION access_role_check_base();
