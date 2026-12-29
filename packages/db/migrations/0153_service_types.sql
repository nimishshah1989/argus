-- Migration 0153: the kinds of service a company sets once, and the service lines on each machine (ADR 0343).
-- Settings > Services (renamed from Asset register) keeps the company's own types under three headings: AMC and
-- warranty, Legal test (with its form number and how long it stays valid) and Calibration. The dates stay on the
-- machine, in `asset_register`, which now names its type, its tenure in months, whether it is renewed, and which
-- contract it was saved with: one contract or one test can cover several machines, each with its own row.
-- Dated in packages/db/test/isolation.test.ts: a type carries a form number and months, which `list_item` (code,
-- label, sort) cannot hold, and a register row must point at a type that exists (a foreign key, not a JSON setting).
-- approved-by: ADR 0343 and the PR review on this file (Nimish, decision card "Approve, build it" on the Services
--   design, thread "Make setup simpler from Bhaven's call", 29 Dec 2026 05:55 UTC).
--   Additive: one table, four nullable or defaulted columns on `asset_register`, a default set of types per company.
--   No existing `asset_register` row is rewritten: its type stays in `notes`, read as before.
-- backup: none needed, no existing row changes. Revert: packages/db/migrations/down/0153_service_types.down.sql.
BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE TABLE service_type (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  -- The register's kinds: AMC and warranty share one heading on screen, legal tests and calibrations have their own.
  kind text NOT NULL CHECK (kind IN ('amc', 'warranty', 'legal', 'calibration')),
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 80),
  -- The statutory form a legal test is recorded on (Form 13 for a pressure vessel); empty for the rest.
  form text CHECK (form IS NULL OR char_length(form) <= 40),
  -- How long a line of this type runs or stays valid; the line may say otherwise.
  months integer CHECK (months IS NULL OR months BETWEEN 1 AND 240),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT service_type_tenant_id_unique UNIQUE (tenant_id, id)
);
CREATE UNIQUE INDEX service_type_name_unique ON service_type (tenant_id, kind, lower(btrim(name)));

-- Every company starts with the four AMC types of the plant's old tool; legal tests and calibrations are the
-- company's own, so none is made up here. A company made later gets the same four the first time its Services types are read.
-- Written before row security is switched on, so the migration role needs no tenant setting to insert them.
INSERT INTO service_type (tenant_id, kind, name)
SELECT t.id, d.kind, d.name
  FROM tenant t
 CROSS JOIN (VALUES ('amc', 'AMC (Comprehensive)'), ('amc', 'AMC (Non-comprehensive)'),
                    ('warranty', 'Extended warranty'), ('amc', 'Service contract')) AS d(kind, name);

ALTER TABLE service_type ENABLE ROW LEVEL SECURITY;
ALTER TABLE service_type FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON service_type
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
GRANT SELECT, INSERT, UPDATE ON service_type TO app_user;
GRANT SELECT ON service_type TO app_backup;
CREATE POLICY backup_read ON service_type FOR SELECT TO app_backup USING (true);

-- The line on a machine: its type, its tenure, whether it is renewed, and the contract it was saved with. All empty on
-- the rows already stored, which keep reading their type from `notes` and their dates from the columns they have.
ALTER TABLE asset_register
  ADD COLUMN service_type_id uuid,
  ADD COLUMN months integer CHECK (months IS NULL OR months BETWEEN 1 AND 240),
  ADD COLUMN contract_id uuid,
  ADD COLUMN not_renewing boolean NOT NULL DEFAULT false,
  ADD CONSTRAINT asset_register_service_type_fk FOREIGN KEY (tenant_id, service_type_id)
    REFERENCES service_type (tenant_id, id) ON DELETE RESTRICT;
CREATE INDEX asset_register_contract_idx ON asset_register (tenant_id, contract_id) WHERE contract_id IS NOT NULL;
CREATE INDEX asset_register_service_type_idx ON asset_register (tenant_id, service_type_id)
  WHERE service_type_id IS NOT NULL;

COMMIT;
