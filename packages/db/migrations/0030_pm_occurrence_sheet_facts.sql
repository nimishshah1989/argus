-- Migration 0030: a planned PM date keeps the three facts Bhavin's PM Plan sheet gives it (ADR 0099).
-- Target date: the day the plan's rule made the PM due, before the date was spread over the week (his `target`).
-- Machine shift: the PM was done as part of moving the machine (his `viaMove`, the cell-shift rule).
-- Routine: his `routine` flag, kept as he gives it.
-- approved-by: ADR 0099 (coordinator, 21 Dec 2026: "add Bhaven's Target date, Machine shift and Routine columns
--   properly"). Additive: one nullable date and two booleans with a default; no existing row is read or rewritten.
-- backup: none needed, no existing row changes. Revert: packages/db/migrations/down/0030_pm_occurrence_sheet_facts.down.sql.
BEGIN;

ALTER TABLE pm_occurrence
  ADD COLUMN target_on date,
  ADD COLUMN machine_shift boolean NOT NULL DEFAULT false,
  ADD COLUMN routine boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN pm_occurrence.target_on IS
  'The day the plan''s rule made this PM due, before it was placed on planned_on (Bhavin''s Target date, ADR 0099).';
COMMENT ON COLUMN pm_occurrence.machine_shift IS
  'The PM was done as part of moving the machine (Bhavin''s Machine shift, ADR 0099).';
COMMENT ON COLUMN pm_occurrence.routine IS
  'Bhavin''s Routine flag on the date, kept as his sheet gives it (ADR 0099).';

COMMIT;
