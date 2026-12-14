-- Revert of 0041_normalised_text.sql. Drops the stored glossary readings; the workers' own words are not touched.
-- destructive-approved: the eight columns hold only what `pnpm glossary:backfill --apply` rebuilds from the original
--   text, so nothing a person wrote is lost.
-- backup: none needed, every dropped value can be recomputed.
BEGIN;
-- A stuck revert must fail, not queue behind a long transaction and block the app behind it.
SET LOCAL lock_timeout = '5s';
DROP TRIGGER report_reading_follows_words ON breakdown_report;
DROP FUNCTION report_reading_follows_words();
DROP TRIGGER ticket_reading_follows_words ON ticket;
DROP FUNCTION ticket_reading_follows_words();
ALTER TABLE breakdown_report
  DROP COLUMN problem_norm, DROP COLUMN problem_terms, DROP COLUMN action_norm, DROP COLUMN action_terms,
  DROP COLUMN cause_norm, DROP COLUMN cause_terms;
ALTER TABLE ticket DROP COLUMN problem_norm, DROP COLUMN problem_terms;
-- Forget the file in the runner's ledger, so the next run applies it again.
DO $$
BEGIN
  IF to_regclass('public.schema_migration') IS NOT NULL THEN
    DELETE FROM schema_migration WHERE filename = '0041_normalised_text.sql';
  END IF;
END $$;
COMMIT;
