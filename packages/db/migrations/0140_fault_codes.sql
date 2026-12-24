-- Migration 0140: part and fault codes on a breakdown report (ADR 0330).
-- Each close report can carry five short codes: where on the machine (`code_system`), which part (`code_part`), what
-- went wrong (`code_fault`), why (`code_cause`) and what was done (`code_action`). The codes come from the reader in
-- `@uptimo/domain` (fault-codes/), which reads the report's own words, or from a person who picked or confirmed them.
--   code_source = 'read':   the reader filled the codes it was sure of; a person has not looked at them.
--   code_source = 'person': a person picked or confirmed them. A re-read never touches such a row.
--   code_source IS NULL:    no code yet (an old row not read, or a reading with nothing sure in it).
-- `code_suggested` keeps, beside a person's codes, what the app suggested at that moment: each code with the word it
-- came from and whether the reader was sure, the reader's version and the two texts it read. Comparing it with what the
-- person chose is how the reader learns (ADR 0330 point 8); it cannot be rebuilt later, so it is stored on every check.
-- `code_read_version` is the reader's version when it last read the row (NULL = never read), so a better reader
-- re-reads only what it wrote. The report's own words are never changed.
-- These are separate from `failure_component` and friends (0015), which keep the plant's maintenance codes (E, M,
-- ATC ...) that the close screen, insight 8 and the repeat figures already use.
-- A reading may never outlive its words: when the problem or the corrective action changes and the statement brings no
-- new reading, the trigger empties a reading the app made (a person's codes stay; the person chose them).
-- approved-by: ADR 0330 and the PR review on this file (thread "Build part and fault codes", 23 Dec 2026).
--   Additive: nullable columns, four checks, one trigger, one index; no existing row is read, rewritten or removed.
-- backup: none needed, no existing row changes. Revert: packages/db/migrations/down/0140_fault_codes.down.sql.
BEGIN;

SET LOCAL lock_timeout = '5s';

ALTER TABLE breakdown_report
  ADD COLUMN code_system text CHECK (char_length(code_system) BETWEEN 1 AND 20),
  ADD COLUMN code_part text CHECK (char_length(code_part) BETWEEN 1 AND 20),
  ADD COLUMN code_fault text CHECK (char_length(code_fault) BETWEEN 1 AND 20),
  ADD COLUMN code_cause text CHECK (char_length(code_cause) BETWEEN 1 AND 20),
  ADD COLUMN code_action text CHECK (char_length(code_action) BETWEEN 1 AND 20),
  ADD COLUMN code_source text CHECK (code_source IN ('read', 'person')),
  ADD COLUMN code_read_version smallint CHECK (code_read_version > 0),
  ADD COLUMN code_suggested jsonb CHECK (code_suggested IS NULL OR jsonb_typeof(code_suggested) = 'object'),
  -- A source says who stands behind codes, so it exists exactly when a code does.
  ADD CONSTRAINT report_code_source_with_codes CHECK (
    (code_source IS NULL) = (code_system IS NULL AND code_part IS NULL AND code_fault IS NULL
                             AND code_cause IS NULL AND code_action IS NULL)),
  -- The reader never guesses a cause (written plainly in about 7% of old reports); only a person picks one.
  ADD CONSTRAINT report_code_cause_by_person CHECK (code_cause IS NULL OR code_source = 'person'),
  ADD CONSTRAINT report_code_read_has_version CHECK (code_source IS DISTINCT FROM 'read' OR code_read_version IS NOT NULL),
  -- A suggestion is only kept as the other half of a person's check.
  ADD CONSTRAINT report_code_suggested_by_person CHECK (code_suggested IS NULL OR code_source = 'person');

CREATE FUNCTION report_codes_follow_words() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (NEW.problem IS DISTINCT FROM OLD.problem OR NEW.corrective_action IS DISTINCT FROM OLD.corrective_action)
     AND NEW.code_read_version IS NOT DISTINCT FROM OLD.code_read_version
     AND NEW.code_source IS NOT DISTINCT FROM OLD.code_source THEN
    IF NEW.code_source = 'read' THEN
      NEW.code_system := NULL;
      NEW.code_part := NULL;
      NEW.code_fault := NULL;
      NEW.code_action := NULL;
      NEW.code_source := NULL;
    END IF;
    IF NEW.code_source IS NULL THEN
      NEW.code_read_version := NULL;
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER report_codes_follow_words
  BEFORE UPDATE OF problem, corrective_action ON breakdown_report
  FOR EACH ROW EXECUTE FUNCTION report_codes_follow_words();

-- "Which part fails most on which machines" groups a plant's reports by these two codes.
CREATE INDEX breakdown_report_codes_idx ON breakdown_report (tenant_id, code_system, code_part);

COMMIT;
