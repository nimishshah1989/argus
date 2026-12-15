-- Revert of 0042_spoken_words.sql. Run it before the reverts of 0017, 0014 and 0013: its trigger watches
-- `person.erasure_hash`, which 0013's revert drops.
-- destructive-approved: drops breakdown_report.problem_lang and corrective_action_lang, the technician's own-language
-- words on a report. The English in `problem` and `corrective_action` is not touched.
-- backup: snapshot first (RDS: aws rds create-db-snapshot; elsewhere pg_dump -Fc) if those words are to be kept.
BEGIN;
DROP TRIGGER person_erased_scrubs_spoken ON person;
DROP FUNCTION person_erased_scrub_spoken();
REVOKE UPDATE (output, updated_at) ON ai_suggestion FROM app_router;
ALTER TABLE breakdown_report DROP COLUMN corrective_action_lang, DROP COLUMN problem_lang;
DO $$ BEGIN
  IF to_regclass('public.schema_migration') IS NOT NULL THEN
    DELETE FROM schema_migration WHERE filename = '0042_spoken_words.sql';
  END IF;
END $$;
COMMIT;
