-- Revert of 0086_manual_library.sql (ADR 0166).
-- destructive-approved: drops `document_page` (every page's reading and picture) and the new columns of `document` and
--   `document_chunk` (vectors, alarm and signal rows' codes, word pairs, models served). Alarm and signal rows are
--   deleted first, because the old rules have no place for them; ordinary passages stay. A manual that serves models only
--   through `model_keys` cannot keep its place under the old rule, so it is deleted with its passages and questions' links.
-- backup: snapshot first (RDS: aws rds create-db-snapshot; elsewhere pg_dump -Fc); the snapshot is the only way back to
--   the readings, which take about an hour of CPU per manual to redo.
-- order: put back the server build from before 0086 first; the build that ships with it reads these columns.
BEGIN;
SET LOCAL lock_timeout = '5s';

DROP TABLE document_page;
DELETE FROM document_chunk WHERE kind <> 'passage';
ALTER TABLE document_chunk DROP CONSTRAINT document_chunk_code_kind;
DROP INDEX document_chunk_code_idx;
ALTER TABLE document_chunk DROP COLUMN restricted, DROP COLUMN embedding, DROP COLUMN code, DROP COLUMN kind;

DELETE FROM document WHERE machine_id IS NULL AND (make IS NULL OR model IS NULL);
ALTER TABLE document DROP CONSTRAINT document_for;
ALTER TABLE document ADD CONSTRAINT document_for CHECK (machine_id IS NOT NULL OR (make IS NOT NULL AND model IS NOT NULL));
DROP INDEX document_model_keys_idx;
ALTER TABLE document DROP CONSTRAINT document_checked_login_tenant_fk;
ALTER TABLE document DROP COLUMN checked_at, DROP COLUMN checked_by_login_id, DROP COLUMN embed_model, DROP COLUMN words,
  DROP COLUMN pages_read, DROP COLUMN kind, DROP COLUMN model_keys;

-- The extension stays: another database object may use it, and it holds no data.

DO $$
BEGIN
  IF to_regclass('public.schema_migration') IS NOT NULL THEN
    DELETE FROM schema_migration WHERE filename = '0086_manual_library.sql';
  END IF;
END $$;
COMMIT;
