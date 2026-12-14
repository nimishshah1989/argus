-- 0040: a voice note's recording may be kept in its `file` row (ADR 0105).
-- Until now only a logo could carry `content` (0011). A voice note is small (at most 512 KB, about 30 seconds as a
-- phone records it), is kept only when the plant's consent says so, and is emptied after 90 days by the nightly
-- job 'speech.purge'. Keeping it in the row means the weekly dump holds it and no disk or bucket is needed.
-- No table is added (D17): what was heard and what the worker approved live in `ai_suggestion`
-- (feature 'transcription'). No row is read or changed here.
BEGIN;
ALTER TABLE file DROP CONSTRAINT file_content_logo_only;
ALTER TABLE file ADD CONSTRAINT file_content_kinds CHECK (
  content IS NULL
  OR (kind = 'logo' AND octet_length(content) <= 262144)
  OR (kind = 'voice' AND octet_length(content) <= 524288)
);
COMMIT;
