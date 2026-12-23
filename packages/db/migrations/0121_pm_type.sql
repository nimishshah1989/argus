-- Migration 0121: the types of PM a company runs (ADR 0278, Bhaven's PM30 and PM31).
-- Until now a machine had one PM, the full one. A `pm_type` is another: a name, the machine categories it is for (or the
-- one machine it was made for), how often it comes round, how long it takes, who does it and its own checklist. A machine
-- takes the types of its category through one `pm_plan` row per machine and type; an empty interval, time or checklist
-- on that row means "as the type says", so a change to the type reaches every machine that did not set its own.
-- A `pm_plan` row with no `pm_type_id` is the full PM, the first type: every existing row, unchanged.
-- approved-by: ADR 0278 (Nimish's card "Approve all four", 23 Dec 2026) and the PR review on this file.
--   Additive: one table and two nullable columns; no existing row is rewritten or removed.
-- backup: none needed, no existing row changes. Revert: packages/db/migrations/down/0121_pm_type.down.sql.
BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE TABLE pm_type (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 80),
  -- The machine types (`machine.category`) it applies to; empty for a type made for one machine.
  categories text[] NOT NULL DEFAULT '{}' CHECK (cardinality(categories) <= 50),
  machine_id uuid,
  interval_days integer NOT NULL CHECK (interval_days BETWEEN 1 AND 3650),
  standard_minutes integer CHECK (standard_minutes BETWEEN 1 AND 10080),
  done_by text NOT NULL DEFAULT 'maintenance' CHECK (done_by IN ('maintenance', 'operator')),
  -- Whether production agrees the day first, as for the full PM (ADR 0095); off, the job starts straight from its date.
  ask_production boolean NOT NULL DEFAULT false,
  checklist jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(checklist) = 'array'),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT pm_type_tenant_id_unique UNIQUE (tenant_id, id),
  CONSTRAINT pm_type_target_check CHECK (machine_id IS NULL OR cardinality(categories) = 0),
  CONSTRAINT pm_type_machine_tenant_fk FOREIGN KEY (tenant_id, machine_id)
    REFERENCES machine (tenant_id, id) ON DELETE RESTRICT
);
-- One name per company list, and per machine for a machine's own types, however it is typed.
CREATE UNIQUE INDEX pm_type_name_unique ON pm_type
  (tenant_id, lower(btrim(name)), COALESCE(machine_id, '00000000-0000-0000-0000-000000000000'::uuid));

ALTER TABLE pm_type ENABLE ROW LEVEL SECURITY;
ALTER TABLE pm_type FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON pm_type
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
GRANT SELECT, INSERT, UPDATE, DELETE ON pm_type TO app_user;
GRANT SELECT ON pm_type TO app_backup;
CREATE POLICY backup_read ON pm_type FOR SELECT TO app_backup USING (true);

ALTER TABLE pm_plan ADD COLUMN pm_type_id uuid;
ALTER TABLE pm_plan ADD COLUMN standard_minutes integer
  CONSTRAINT pm_plan_standard_minutes_check CHECK (standard_minutes BETWEEN 1 AND 10080);
ALTER TABLE pm_plan ADD CONSTRAINT pm_plan_type_tenant_fk FOREIGN KEY (tenant_id, pm_type_id)
  REFERENCES pm_type (tenant_id, id) ON DELETE RESTRICT;
ALTER TABLE pm_plan ADD CONSTRAINT pm_plan_type_machine_check CHECK (pm_type_id IS NULL OR machine_id IS NOT NULL);
CREATE UNIQUE INDEX pm_plan_machine_type_unique ON pm_plan (tenant_id, machine_id, pm_type_id)
  WHERE pm_type_id IS NOT NULL;

COMMIT;
