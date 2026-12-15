-- Migration 0025: what the spares module needs beyond 0017 (ADR 0090). Five columns, no table.
--   `spare.pending`                        a name someone typed at close-out, or one collected from old reports, that
--                                          the storekeeper has not yet matched to the spare master
--   `spare.merged_into_id`                 the spare a typed name turned out to be; its lines moved there
--   `spare.critical_decided_at` / `_by_person_id`   a supervisor's yes or no on "is this a critical spare"
--   `spare_issue.override_reason`          why a line was allowed to take the stock below zero
-- Apply with scripts/migrate.ts, not raw psql.
-- approved-by: ADR 0090 and the PR review on this file. Additive only: no row is rewritten and nothing is dropped.
-- backup: none needed for the up (new nullable columns and one column with a constant default). Revert:
--   packages/db/migrations/down/0025_spares_bridge.down.sql (it drops the five columns with what they hold, so take a
--   snapshot before a revert).

BEGIN;

SET LOCAL lock_timeout = '5s';

ALTER TABLE spare ADD COLUMN pending boolean NOT NULL DEFAULT false;
ALTER TABLE spare ADD COLUMN merged_into_id uuid;
ALTER TABLE spare ADD COLUMN critical_decided_at timestamptz;
ALTER TABLE spare ADD COLUMN critical_decided_by_person_id uuid;

-- A merged name is switched off and points at a different spare of the same plant; a critical decision has its time.
ALTER TABLE spare ADD CONSTRAINT spare_merged_into_tenant_fk FOREIGN KEY (tenant_id, merged_into_id)
  REFERENCES spare (tenant_id, id);
ALTER TABLE spare ADD CONSTRAINT spare_merged_is_off
  CHECK (merged_into_id IS NULL OR (NOT active AND merged_into_id <> id));
ALTER TABLE spare ADD CONSTRAINT spare_critical_decider_tenant_fk FOREIGN KEY (tenant_id, critical_decided_by_person_id)
  REFERENCES person (tenant_id, id);
ALTER TABLE spare ADD CONSTRAINT spare_critical_decision_has_time
  CHECK (critical_decided_by_person_id IS NULL OR critical_decided_at IS NOT NULL);

-- The storekeeper's queue reads the typed names that are still open.
CREATE INDEX spare_pending_idx ON spare (tenant_id, created_at) WHERE pending AND active;

-- A fixed list, not free text: a typed reason would be a note, and notes about a spare belong in its thread (ADR 0082).
ALTER TABLE spare_issue ADD COLUMN override_reason text
  CHECK (override_reason IN ('stock_file_old', 'received_not_posted', 'count_wrong', 'borrowed'));

COMMIT;
