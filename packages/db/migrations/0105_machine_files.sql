-- Migration 0105: a machine keeps its own documents (Bhaven's review row 84, ADR 0222).
-- A document or photo uploaded on a machine page is a `file` row with the machine's id. History cannot be lost (0009
-- took DELETE away from the app), so "remove" marks the row with when it was removed and every read leaves it out.
-- approved-by: ADR 0222 and the PR review on this file (thread "Fix everything in Bhaven's review notes", 20 Dec).
--   Additive: two nullable columns and one index; no existing row is read, rewritten or removed.
-- backup: none needed, no existing row changes. Revert: packages/db/migrations/down/0105_machine_files.down.sql.
BEGIN;

ALTER TABLE file ADD COLUMN machine_id uuid;
ALTER TABLE file ADD CONSTRAINT file_machine_tenant_fk
  FOREIGN KEY (tenant_id, machine_id) REFERENCES machine (tenant_id, id);
ALTER TABLE file ADD COLUMN removed_at timestamptz;
CREATE INDEX file_machine_idx ON file (tenant_id, machine_id) WHERE machine_id IS NOT NULL;
COMMENT ON COLUMN file.machine_id IS 'The machine this document belongs to (ADR 0222); null for every other file.';
COMMENT ON COLUMN file.removed_at IS
  'When a machine document was removed from its page (ADR 0222); the row and its bytes stay.';

COMMIT;
