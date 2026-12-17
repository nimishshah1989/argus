-- Revert of 0085_manuals.sql (ADR 0165).
-- destructive-approved: drops `document`, `document_chunk` and `document_question` (every uploaded manual's passages
--   and every question asked of them) and the kept manual PDFs (file rows of kind 'manual'), because the old rules do
--   not allow them. Answers in `ai_suggestion` stay but are read by nothing.
-- backup: snapshot first (RDS: aws rds create-db-snapshot; elsewhere pg_dump -Fc); the snapshot is the only way back
--   to the uploaded manuals.
-- order: put back the server build from before 0085 first; the build that ships with it reads these tables.
BEGIN;
SET LOCAL lock_timeout = '5s';

DROP TRIGGER person_erased_scrubs_questions ON person;
DROP FUNCTION person_erased_scrub_questions();
DROP TABLE document_question;
DROP TABLE document_chunk;
DROP TABLE document;
DELETE FROM file WHERE kind = 'manual';
ALTER TABLE file DROP CONSTRAINT file_content_kinds;
ALTER TABLE file ADD CONSTRAINT file_content_kinds CHECK (
  content IS NULL
  OR (kind = 'logo' AND octet_length(content) <= 262144)
  OR (kind IN ('photo', 'document') AND octet_length(content) <= 10485760)
  OR (kind = 'voice' AND octet_length(content) <= 524288)
);
ALTER TABLE file DROP CONSTRAINT file_kind_check;
ALTER TABLE file ADD CONSTRAINT file_kind_check
  CHECK (kind IN ('pdf', 'photo', 'voice', 'signature', 'import', 'logo', 'document'));

DO $$
BEGIN
  IF to_regclass('public.schema_migration') IS NOT NULL THEN
    DELETE FROM schema_migration WHERE filename = '0085_manuals.sql';
  END IF;
END $$;
COMMIT;
