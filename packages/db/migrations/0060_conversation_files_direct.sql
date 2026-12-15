-- Migration 0060: what conversation on work needs beyond 0017 (ADR 0125). No new table.
--   1. A photo or a document shared in a conversation keeps its bytes in its `file` row, as a logo does (0011), up to
--      10 MB. Until now only a logo could. The server has no object store wired, and a file on the instance's disk is
--      in no database backup and is lost with the instance.
--   2. `file.name`: the name the sender's file had, shown beside a document and used when it is downloaded.
--   3. A direct conversation between two people is a `thread` of kind `direct` with `direct_key`, the two person ids
--      in order, so the same two people can never have two.
--   4. Erasing a person takes their name out of the file names of the plant too (0017 does bodies and room titles).
-- Apply with scripts/migrate.ts, not raw psql: the runner lends app_router CREATE on schema public for the OWNER TO
-- below and owns the transaction (D24 point 4).
-- approved-by: ADR 0125 (Nimish's 14 Dec instruction to build conversation on work now, relayed with his messages)
--   and the PR review on this file. The three drops are the CHECKs `file_content_logo_only`, `thread_kind_check` and
--   `thread_target`, each re-created in the same transaction and each wider than before, so every existing row still
--   passes and none is rewritten. The UPDATE is inside the erasure trigger function: it runs only when the router
--   role erases a person. The REVOKE takes PUBLIC's default EXECUTE off that function.
-- backup: none needed to apply; the up adds two nullable columns, one index, one trigger and three wider CHECKs.
--   Before a revert take a snapshot (RDS: aws rds create-db-snapshot; elsewhere pg_dump -Fc): the down file drops
--   `file.name` and stops if a direct conversation or a stored attachment exists.
--   Revert: packages/db/migrations/down/0060_conversation_files_direct.down.sql.

BEGIN;

-- A stuck deploy must fail, not queue behind a long transaction and block the app behind it.
SET LOCAL lock_timeout = '5s';

-- Re-creating a CHECK validates every existing row. On RDS the migration role owns the tables but is not a superuser,
-- so FORCE row security would hide rows from that read (D24 point 5): row security off for this transaction, FORCE
-- lifted on the two tables and put back at the end.
SET LOCAL row_security = off;
ALTER TABLE file NO FORCE ROW LEVEL SECURITY;
ALTER TABLE thread NO FORCE ROW LEVEL SECURITY;

-- 1. Bytes in the row for a logo (256 KB, as before) and for a photo or document of a conversation (10 MB).
ALTER TABLE file DROP CONSTRAINT file_content_logo_only;
ALTER TABLE file ADD CONSTRAINT file_content_kinds CHECK (
  content IS NULL
  OR (kind = 'logo' AND octet_length(content) <= 262144)
  OR (kind IN ('photo', 'document') AND octet_length(content) <= 10485760)
);

-- 2. The sender's file name. Personal data like a message body: it can hold a person's name.
ALTER TABLE file ADD COLUMN name text CHECK (name IS NULL OR (btrim(name) <> '' AND char_length(name) <= 120));

-- 3. Direct conversations. `direct_key` is `<person id>:<person id>`, the smaller id first.
ALTER TABLE thread ADD COLUMN direct_key text
  CHECK (direct_key IS NULL OR (
    direct_key ~ '^[0-9a-f-]{36}:[0-9a-f-]{36}$'
    AND split_part(direct_key, ':', 1) COLLATE "C" < split_part(direct_key, ':', 2) COLLATE "C"
  ));
ALTER TABLE thread DROP CONSTRAINT thread_kind_check;
ALTER TABLE thread ADD CONSTRAINT thread_kind_check CHECK (kind IN ('ticket', 'pm', 'machine', 'room', 'direct'));
ALTER TABLE thread DROP CONSTRAINT thread_target;
ALTER TABLE thread ADD CONSTRAINT thread_target CHECK (
  (kind = 'ticket') = (ticket_id IS NOT NULL)
  AND (kind = 'pm') = (pm_occurrence_id IS NOT NULL)
  AND (kind = 'machine') = (machine_id IS NOT NULL)
  AND (kind = 'room') = (title IS NOT NULL)
  AND (kind = 'direct') = (direct_key IS NOT NULL)
);
CREATE UNIQUE INDEX thread_direct_unique ON thread (tenant_id, direct_key) WHERE direct_key IS NOT NULL;

-- 4. Erased stays erased, for file names. The same whole-word pattern as 0017's trigger, over the person's name, short
-- name, number and own usernames. The router role already reads and updates `file` (0009).
CREATE FUNCTION person_erased_scrub_file_names() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE pat text;
BEGIN
  -- Only an operator in the router role erases a person (D24); a stray write of the hash by the app role scrubs nothing.
  IF NOT pg_has_role(session_user, 'app_router', 'member') THEN RETURN NEW; END IF;
  SELECT '(?<![^[:space:][:punct:]])(?:' || string_agg(
      regexp_replace(regexp_replace(t, '([^[:alnum:][:space:]])', '\\\1', 'g'), '\s+', '\\s+', 'g'),
      '|' ORDER BY length(t) DESC, t) || ')(?![^[:space:][:punct:]])'
    INTO pat
  FROM (
    SELECT DISTINCT btrim(x) AS t
    FROM unnest(ARRAY[OLD.name, OLD.short_name, OLD.phone]
      || ARRAY(SELECT username FROM login WHERE tenant_id = OLD.tenant_id AND person_id = OLD.id AND NOT shared)) x
    WHERE length(btrim(coalesce(x, ''))) >= 3 AND lower(btrim(x)) <> 'former staff'
  ) s;
  IF pat IS NOT NULL THEN
    UPDATE file SET name = left(regexp_replace(name, pat, 'Former staff', 'gi'), 120), updated_at = now()
    WHERE tenant_id = OLD.tenant_id AND name ~* pat;
  END IF;
  RETURN NEW;
END $$;
ALTER FUNCTION person_erased_scrub_file_names() OWNER TO app_router;
REVOKE ALL ON FUNCTION person_erased_scrub_file_names() FROM PUBLIC;
CREATE TRIGGER person_erased_scrubs_file_names BEFORE UPDATE OF erasure_hash ON person
  FOR EACH ROW WHEN (OLD.erasure_hash IS NULL AND NEW.erasure_hash IS NOT NULL)
  EXECUTE FUNCTION person_erased_scrub_file_names();

ALTER TABLE file FORCE ROW LEVEL SECURITY;
ALTER TABLE thread FORCE ROW LEVEL SECURITY;

COMMIT;
