-- Migration 0055: a person's dashboard can be shared, read-only, with whole roles (ADR 0121).
-- One column on `dashboard` (0017): `shared_with`, the sign-in roles that may open the dashboard besides its owner.
-- Only a person's dashboard can be shared; a role's dashboard already belongs to everyone of that role.
-- No new table (D17's rule, ADR 0082): the list of roles is short and lives on the row it describes.
-- Apply with scripts/migrate.ts, not raw psql.
-- approved-by: ADR 0121 and the PR review on this file. Additive: one column with a default, two CHECKs and one
--   partial index; no row is rewritten beyond taking the default, and nothing is dropped.
-- backup: none needed for the up (additive, no row changed). Revert:
--   packages/db/migrations/down/0055_dashboard_shared_with.down.sql, which drops the column and with it every share
--   (the dashboards themselves stay), so take a snapshot before a revert.

BEGIN;

-- A stuck deploy must fail, not queue behind a long transaction and block the app behind it.
SET LOCAL lock_timeout = '5s';

ALTER TABLE dashboard
  ADD COLUMN shared_with text[] NOT NULL DEFAULT '{}'
    CONSTRAINT dashboard_shared_with_check CHECK (
      shared_with <@ ARRAY['operator', 'technician', 'supervisor', 'head', 'plant_head', 'admin', 'board']::text[]
      AND array_position(shared_with, NULL) IS NULL
      AND cardinality(shared_with) <= 7
    );
-- A role's dashboard is not shared: it is already everyone's of that role.
ALTER TABLE dashboard
  ADD CONSTRAINT dashboard_share_is_personal CHECK (owner_person_id IS NOT NULL OR shared_with = '{}');
-- "Which dashboards are shared in this plant" reads only the shared ones.
CREATE INDEX dashboard_shared_idx ON dashboard (tenant_id) WHERE shared_with <> '{}';

COMMIT;
