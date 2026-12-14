-- Revert of 0060_conversation_files_direct.sql (ADR 0125).
-- destructive-approved: drops `file.name` (the names of shared files), `thread.direct_key`, the index
--   `thread_direct_unique`, and the erasure trigger for file names with its function; restores the logo-only CHECK on
--   `file.content` and the four-kind CHECKs on `thread`.
-- backup: snapshot first (RDS: aws rds create-db-snapshot; elsewhere pg_dump -Fc). A revert that reaches a direct
--   conversation, or a photo or document whose bytes are in its row, stops: the old CHECKs cannot hold those rows, so
--   restore the snapshot instead of rewriting them.
BEGIN;
SET LOCAL lock_timeout = '5s';

-- The checks below must see every row (D24 point 5).
SET LOCAL row_security = off;
ALTER TABLE file NO FORCE ROW LEVEL SECURITY;
ALTER TABLE thread NO FORCE ROW LEVEL SECURITY;

DO $$
DECLARE n bigint;
BEGIN
  SELECT count(*) INTO n FROM thread WHERE kind = 'direct';
  IF n > 0 THEN
    RAISE EXCEPTION 'Revert stopped: % direct conversation(s) exist; the old CHECK cannot hold them. '
      'Restore the snapshot instead.', n;
  END IF;
  SELECT count(*) INTO n FROM file WHERE content IS NOT NULL AND kind <> 'logo';
  IF n > 0 THEN
    RAISE EXCEPTION 'Revert stopped: % shared file(s) keep their bytes in the row; the old CHECK cannot hold them. '
      'Restore the snapshot instead.', n;
  END IF;
END $$;

DROP TRIGGER person_erased_scrubs_file_names ON person;
DROP FUNCTION person_erased_scrub_file_names();

DROP INDEX thread_direct_unique;
ALTER TABLE thread DROP CONSTRAINT thread_target;
ALTER TABLE thread DROP CONSTRAINT thread_kind_check;
ALTER TABLE thread DROP COLUMN direct_key;
ALTER TABLE thread ADD CONSTRAINT thread_kind_check CHECK (kind IN ('ticket', 'pm', 'machine', 'room'));
ALTER TABLE thread ADD CONSTRAINT thread_target CHECK (
  (kind = 'ticket') = (ticket_id IS NOT NULL)
  AND (kind = 'pm') = (pm_occurrence_id IS NOT NULL)
  AND (kind = 'machine') = (machine_id IS NOT NULL)
  AND (kind = 'room') = (title IS NOT NULL)
);

ALTER TABLE file DROP COLUMN name;
ALTER TABLE file DROP CONSTRAINT file_content_kinds;
ALTER TABLE file ADD CONSTRAINT file_content_logo_only
  CHECK (content IS NULL OR (kind = 'logo' AND octet_length(content) <= 262144));

ALTER TABLE file FORCE ROW LEVEL SECURITY;
ALTER TABLE thread FORCE ROW LEVEL SECURITY;

-- Forget the file in the runner's ledger, so the next run applies it again.
DO $$
BEGIN
  IF to_regclass('public.schema_migration') IS NOT NULL THEN
    DELETE FROM schema_migration WHERE filename = '0060_conversation_files_direct.sql';
  END IF;
END $$;

COMMIT;
