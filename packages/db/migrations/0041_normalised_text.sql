-- 0041: the glossary's reading of floor text is stored beside the text itself (ADR 0106).
-- A worker writes "leakge", "lekage" or "લીકેજ"; the maintenance glossary (`@uptimo/domain/glossary`) reads all of
-- them as "leakage". Until now that reading was worked out and thrown away, so nothing could count or search on it.
-- Each free-text field a worker fills gets two columns: `…_norm`, the same sentence in lower case with every known
-- spelling replaced by its term, and `…_terms`, the distinct glossary terms found, in the order they appear.
--   ticket:           problem
--   breakdown_report: problem, corrective_action (`action_…`), root_cause (`cause_…`)
-- The worker's own words are never changed: the original column stays as written and is the only one a screen shows.
-- NULL means "not read yet" (a history row, or the words changed after they were read); an empty list means "read,
-- no glossary term in it". `pnpm glossary:backfill` fills the NULLs and re-reads rows after the glossary grows.
-- No table is added (D17, ADR 0082): the reading belongs to the row it reads.
-- A reading may never outlive its words. When the original changes and the statement did not bring a new reading
-- (the erasure of a leaver's name is plain SQL and cannot run the glossary), the trigger empties the reading, so a
-- scrubbed name cannot survive in `…_norm`.
-- Adding a nullable column without a default rewrites no row and holds its lock for an instant.
BEGIN;

SET LOCAL lock_timeout = '5s';

ALTER TABLE ticket
  ADD COLUMN problem_norm text,
  ADD COLUMN problem_terms text[],
  ADD CONSTRAINT ticket_problem_reading CHECK ((problem_norm IS NULL) = (problem_terms IS NULL));

ALTER TABLE breakdown_report
  ADD COLUMN problem_norm text,
  ADD COLUMN problem_terms text[],
  ADD COLUMN action_norm text,
  ADD COLUMN action_terms text[],
  ADD COLUMN cause_norm text,
  ADD COLUMN cause_terms text[],
  ADD CONSTRAINT report_problem_reading CHECK ((problem_norm IS NULL) = (problem_terms IS NULL)),
  ADD CONSTRAINT report_action_reading CHECK ((action_norm IS NULL) = (action_terms IS NULL)),
  ADD CONSTRAINT report_cause_reading CHECK ((cause_norm IS NULL) = (cause_terms IS NULL)),
  ADD CONSTRAINT report_action_reading_has_words CHECK (action_norm IS NULL OR corrective_action IS NOT NULL),
  ADD CONSTRAINT report_cause_reading_has_words CHECK (cause_norm IS NULL OR root_cause IS NOT NULL);

CREATE FUNCTION ticket_reading_follows_words() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.problem IS DISTINCT FROM OLD.problem AND NEW.problem_norm IS NOT DISTINCT FROM OLD.problem_norm
     AND NEW.problem_terms IS NOT DISTINCT FROM OLD.problem_terms THEN
    NEW.problem_norm := NULL;
    NEW.problem_terms := NULL;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER ticket_reading_follows_words BEFORE UPDATE OF problem ON ticket
  FOR EACH ROW EXECUTE FUNCTION ticket_reading_follows_words();

CREATE FUNCTION report_reading_follows_words() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.problem IS DISTINCT FROM OLD.problem AND NEW.problem_norm IS NOT DISTINCT FROM OLD.problem_norm
     AND NEW.problem_terms IS NOT DISTINCT FROM OLD.problem_terms THEN
    NEW.problem_norm := NULL;
    NEW.problem_terms := NULL;
  END IF;
  IF NEW.corrective_action IS DISTINCT FROM OLD.corrective_action
     AND NEW.action_norm IS NOT DISTINCT FROM OLD.action_norm
     AND NEW.action_terms IS NOT DISTINCT FROM OLD.action_terms THEN
    NEW.action_norm := NULL;
    NEW.action_terms := NULL;
  END IF;
  IF NEW.root_cause IS DISTINCT FROM OLD.root_cause AND NEW.cause_norm IS NOT DISTINCT FROM OLD.cause_norm
     AND NEW.cause_terms IS NOT DISTINCT FROM OLD.cause_terms THEN
    NEW.cause_norm := NULL;
    NEW.cause_terms := NULL;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER report_reading_follows_words
  BEFORE UPDATE OF problem, corrective_action, root_cause ON breakdown_report
  FOR EACH ROW EXECUTE FUNCTION report_reading_follows_words();

-- "Which rows name leakage?" is an array question; the index keeps it off a full read of the year.
CREATE INDEX ticket_problem_terms_idx ON ticket USING gin (problem_terms);
CREATE INDEX breakdown_report_problem_terms_idx ON breakdown_report USING gin (problem_terms);

COMMIT;
