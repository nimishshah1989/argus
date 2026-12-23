-- Migration 0120: a PM job's report is saved as it is filled (ADR 0276 rule 4, step b).
-- `ticket.pm_draft` holds the unfinished PM report of an open PM job: the points not done yet, the readings, a note per
-- point, a comment per section, the closing comment, who saved it last and when. It is written by
-- PUT /api/v1/tickets/:id/pm-draft and read back with the ticket, so a technician who leaves the form, loses signal or
-- changes phone finds it as it was. The close stores the finished report on `breakdown_report.pm_report` as before and
-- clears the draft. NULL on every other ticket.
-- A column, not a table (table budget, D17): one draft per job, never queried across jobs. RLS is the ticket's own.
-- approved-by: ADR 0276 and the PR review on this file (thread "Build the PM workflow end to end", 22 Dec 2026).
--   Additive: one nullable column; no existing row is read, rewritten or removed.
-- backup: none needed, no existing row changes. Revert: packages/db/migrations/down/0120_ticket_pm_draft.down.sql.
BEGIN;

ALTER TABLE ticket ADD COLUMN pm_draft jsonb
  CONSTRAINT ticket_pm_draft_object CHECK (pm_draft IS NULL OR jsonb_typeof(pm_draft) = 'object');

COMMIT;
