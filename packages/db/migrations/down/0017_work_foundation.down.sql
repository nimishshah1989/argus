-- Revert of 0017_work_foundation.sql (ADR 0082).
-- destructive-approved: drops `dashboard`, `thread_member`, `message`, `thread` (every conversation), `plan_snapshot`,
--   `placement`, `position` (the whole manpower board), `pm_assignment`, `pm_occurrence` (every planned PM date and its
--   state), `spare_issue` and `spare` (the spare master, its stock figures and every issue), the eight roster columns on
--   `person`, `file.message_id`, and the erasure trigger and its function; restores the six-kind CHECK on `file` and
--   the three-direction CHECK on `glossary_term`.
-- backup: snapshot first (RDS: aws rds create-db-snapshot; elsewhere pg_dump -Fc). A revert that reaches a `document`
--   file or a Hindi glossary term stops: the old CHECKs cannot hold those rows, so restore the snapshot instead of
--   rewriting them.
BEGIN;
SET LOCAL lock_timeout = '5s';

-- The checks below must see every row. On RDS the migration role owns the tables but is not a superuser, so FORCE row
-- security would hide rows (D24 point 5): turn row security off and lift FORCE for this transaction.
SET LOCAL row_security = off;
ALTER TABLE file NO FORCE ROW LEVEL SECURITY;
ALTER TABLE glossary_term NO FORCE ROW LEVEL SECURITY;

DO $$
DECLARE n bigint;
BEGIN
  SELECT count(*) INTO n FROM file WHERE kind = 'document';
  IF n > 0 THEN
    RAISE EXCEPTION 'Revert stopped: % file(s) are of kind document; the old CHECK cannot hold them. '
      'Restore the snapshot instead.', n;
  END IF;
  SELECT count(*) INTO n FROM glossary_term WHERE direction IN ('hi', 'hi-Latn');
  IF n > 0 THEN
    RAISE EXCEPTION 'Revert stopped: % glossary term(s) are Hindi; the old CHECK cannot hold them. '
      'Restore the snapshot instead.', n;
  END IF;
END $$;

DROP TRIGGER person_erased_scrubs_work ON person;
DROP FUNCTION person_erased_scrub_work();

ALTER TABLE glossary_term DROP CONSTRAINT glossary_term_direction_check;
ALTER TABLE glossary_term ADD CONSTRAINT glossary_term_direction_check
  CHECK (direction IN ('gu', 'gu-Latn', 'en'));

ALTER TABLE file DROP CONSTRAINT file_kind_check;
ALTER TABLE file ADD CONSTRAINT file_kind_check
  CHECK (kind IN ('pdf', 'photo', 'voice', 'signature', 'import', 'logo'));
-- The column goes with its index and its link to `message`.
ALTER TABLE file DROP COLUMN message_id;

DROP TABLE dashboard;
-- Children before parents.
DROP TABLE thread_member;
DROP TABLE message;
DROP TABLE thread;
DROP TABLE plan_snapshot;
DROP TABLE placement;
DROP TABLE position;
DROP TABLE pm_assignment;
DROP TABLE pm_occurrence;
DROP TABLE spare_issue;
DROP TABLE spare;
DROP FUNCTION spare_clean_aliases();

DROP INDEX person_employee_code_unique;
ALTER TABLE person
  DROP COLUMN employee_code,
  DROP COLUMN employment_type,
  DROP COLUMN max_shift_hours,
  DROP COLUMN works_sunday,
  DROP COLUMN two_machines,
  DROP COLUMN machine_group,
  DROP COLUMN fixed_shift,
  DROP COLUMN roster_role;

ALTER TABLE file FORCE ROW LEVEL SECURITY;
ALTER TABLE glossary_term FORCE ROW LEVEL SECURITY;

-- Forget the file in the runner's ledger, so the next run applies it again.
DO $$
BEGIN
  IF to_regclass('public.schema_migration') IS NOT NULL THEN
    DELETE FROM schema_migration WHERE filename = '0017_work_foundation.sql';
  END IF;
END $$;

COMMIT;
