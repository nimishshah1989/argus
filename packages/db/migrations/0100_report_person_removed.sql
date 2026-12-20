-- Migration 0100: a name can be taken off a breakdown report (Bhaven's review row 56, ADR 0214).
-- The report's Edit form changes who did the job and who supported it. History cannot be lost (0009 took DELETE away
-- from the app), so a name taken off stays as its row, marked with when it was taken off; every read of a report's
-- people leaves those rows out, and putting the name back clears the mark.
-- approved-by: ADR 0214 and the PR review on this file (thread "Rebuild the Desk per Bhaven's review", 20 Dec).
--   Additive: one nullable column; no existing row is read, rewritten or removed.
-- backup: none needed, no existing row changes. Revert: packages/db/migrations/down/0100_report_person_removed.down.sql.
BEGIN;

ALTER TABLE breakdown_report_person ADD COLUMN removed_at timestamptz;
COMMENT ON COLUMN breakdown_report_person.removed_at IS
  'When an edit of the report took this name off it (ADR 0214); null while the name is on the report.';

COMMIT;
