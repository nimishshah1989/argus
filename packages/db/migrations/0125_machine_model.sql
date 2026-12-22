-- Migration 0125: a machine model's maker specs (ADR 0280).
-- One spec sheet covers every machine of that model, so specs are kept once per model and each machine finds its
-- model through its own `machine.model` text, matched loosely ("VX 800" = "VX-800" = "vx800": `model_key` is
-- that text in capitals with spaces, dashes, dots, slashes and underscores dropped). `aliases` holds other spellings
-- the plant uses, as keys. `specs` maps a spec key (packages/shared/src/machine-specs.ts) to its value, the person who
-- confirmed it (a person id, never a name), when, and the sheet it was read from: a value nobody confirmed is never
-- saved, and a value never entered is absent, never guessed.
-- Dated in packages/db/test/isolation.test.ts: specs belong to a model, not to a machine (`machine.metadata` would
-- copy one sheet onto every machine and drift), and no existing table holds a model (ADR 0280 says why).
-- approved-by: ADR 0280 and the PR review on this file (thread "Show machine capacity by size", 22 Dec 2026).
--   Additive: one table; no existing row is read, rewritten or removed.
-- backup: none needed, no existing row changes. Revert: packages/db/migrations/down/0125_machine_model.down.sql.
BEGIN;

CREATE TABLE machine_model (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  model_key text NOT NULL CHECK (model_key ~ '^[A-Z0-9]{1,80}$'),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 80),
  make text CHECK (make IS NULL OR length(btrim(make)) BETWEEN 1 AND 80),
  envelope text NOT NULL CHECK (envelope IN ('table', 'turning')),
  aliases text[] NOT NULL DEFAULT '{}' CHECK (cardinality(aliases) <= 20),
  -- {"xTravel": {"value": 1100, "by": person id | null, "at": ISO time, "fileName": text | null, "page": n | null}, ...}
  specs jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(specs) = 'object'),
  updated_by_login_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT machine_model_key_unique UNIQUE (tenant_id, model_key),
  CONSTRAINT machine_model_login_tenant_fk FOREIGN KEY (tenant_id, updated_by_login_id)
    REFERENCES login (tenant_id, id) ON DELETE SET NULL (updated_by_login_id)
);

ALTER TABLE machine_model ENABLE ROW LEVEL SECURITY;
ALTER TABLE machine_model FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON machine_model
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
GRANT SELECT, INSERT, UPDATE, DELETE ON machine_model TO app_user;
GRANT SELECT ON machine_model TO app_backup;
CREATE POLICY backup_read ON machine_model FOR SELECT TO app_backup USING (true);

COMMIT;
