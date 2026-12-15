-- Revert of 0080_voice_content.sql. A voice note may not carry content again; 0060's rule is back.
-- destructive-approved: empties the kept voice recordings (file.content where kind = 'voice'), because the old rule
-- does not allow them. The texts heard and approved are in ai_suggestion and are not touched.
-- backup: snapshot first (RDS: aws rds create-db-snapshot; elsewhere pg_dump -Fc) if the recordings are to be kept.
BEGIN;
UPDATE file SET content = NULL WHERE kind = 'voice' AND content IS NOT NULL;
ALTER TABLE file DROP CONSTRAINT file_content_kinds;
ALTER TABLE file ADD CONSTRAINT file_content_kinds CHECK (
  content IS NULL
  OR (kind = 'logo' AND octet_length(content) <= 262144)
  OR (kind IN ('photo', 'document') AND octet_length(content) <= 10485760)
);
DO $$ BEGIN
  IF to_regclass('public.schema_migration') IS NOT NULL THEN
    DELETE FROM schema_migration WHERE filename = '0080_voice_content.sql';
  END IF;
END $$;
COMMIT;
