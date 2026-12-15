-- 0080: a voice note's recording may be kept in its `file` row (ADR 0105).
-- Until now a logo (0011) and a photo or document shared in a conversation (0060) could carry `content`. A voice note
-- is small (at most 512 KB, about 30 seconds as a phone records it), is kept only when the plant's consent says so,
-- and is emptied after 90 days by the nightly job 'speech.purge'. Keeping it in the row means the weekly dump holds
-- it and no disk or bucket is needed. No table is added (D17): what was heard and what the worker approved live in
-- `ai_suggestion` (feature 'transcription').
-- Numbered 0080, not 0040: 0060 already replaced `file_content_logo_only` with `file_content_kinds` on staging, so
-- this file must sort after it (docs/loop/RESERVED.md, rule 2).
-- approved-by: the PR review on this file (PR 944, thread "Add voice entry in Gujarati", 14 Dec); ADR 0105. One CHECK
-- rule on `file` is replaced by a wider one; no table, column or row is added, read or changed.
-- backup: none needed, no row is read or changed.
BEGIN;
ALTER TABLE file DROP CONSTRAINT file_content_kinds;
ALTER TABLE file ADD CONSTRAINT file_content_kinds CHECK (
  content IS NULL
  OR (kind = 'logo' AND octet_length(content) <= 262144)
  OR (kind IN ('photo', 'document') AND octet_length(content) <= 10485760)
  OR (kind = 'voice' AND octet_length(content) <= 524288)
);
COMMIT;
