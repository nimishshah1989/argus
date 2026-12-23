-- Migration 0123: the PM setup of a machine kind (ADR 0278, second addendum; Nimish, 23 Dec 2026).
-- A PM type may be covered by the bigger PM of its machine: done on 10 January, the full PM also counts as that week's
-- round. A machine left out of a type says why. A machine whose full PM was given a first date here keeps getting its
-- next one from the nightly run, as the other types do; until somebody gives it one, nothing about it changes.
-- approved-by: ADR 0278 and Nimish's message of 23 Dec 2026 on PM as a configuration, and the PR review on this file.
--   Additive: three columns, two of them empty and one with a constant default; no existing row is rewritten or removed.
-- backup: none needed, no existing row changes. Revert: packages/db/migrations/down/0123_pm_setup.down.sql.
BEGIN;
SET LOCAL lock_timeout = '5s';

ALTER TABLE pm_type ADD COLUMN covered_by_bigger boolean NOT NULL DEFAULT false;
ALTER TABLE pm_plan ADD COLUMN off_reason text
  CONSTRAINT pm_plan_off_reason_check CHECK (length(btrim(off_reason)) BETWEEN 1 AND 200);
ALTER TABLE pm_plan ADD COLUMN starts_on date;

COMMIT;
