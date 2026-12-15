-- Revert of 0025_spares_bridge.sql (ADR 0090).
-- destructive-approved: drops `spare.pending`, `spare.merged_into_id`, `spare.critical_decided_at`,
--   `spare.critical_decided_by_person_id` and `spare_issue.override_reason` with what they hold: which names still wait
--   for the storekeeper, which spare a merged name became, who decided a spare is critical, and why a line went below
--   the stock. The spares, their stock and every issue stay.
-- backup: snapshot first (RDS: aws rds create-db-snapshot; elsewhere pg_dump -Fc).
BEGIN;
SET LOCAL lock_timeout = '5s';

ALTER TABLE spare_issue DROP COLUMN override_reason;
DROP INDEX spare_pending_idx;
ALTER TABLE spare DROP CONSTRAINT spare_critical_decision_has_time;
ALTER TABLE spare DROP CONSTRAINT spare_critical_decider_tenant_fk;
ALTER TABLE spare DROP CONSTRAINT spare_merged_is_off;
ALTER TABLE spare DROP CONSTRAINT spare_merged_into_tenant_fk;
ALTER TABLE spare DROP COLUMN critical_decided_by_person_id;
ALTER TABLE spare DROP COLUMN critical_decided_at;
ALTER TABLE spare DROP COLUMN merged_into_id;
ALTER TABLE spare DROP COLUMN pending;

-- Forget the file in the runner's ledger, so the next run applies it again.
DO $$
BEGIN
  IF to_regclass('public.schema_migration') IS NOT NULL THEN
    DELETE FROM schema_migration WHERE filename = '0025_spares_bridge.sql';
  END IF;
END $$;

COMMIT;
