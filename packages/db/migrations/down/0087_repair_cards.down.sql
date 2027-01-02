-- Revert of 0087_repair_cards.sql (ADR 0167).
-- destructive-approved: drops every repair card, its checked state and the machines it was checked on. The alarm rows,
--   passages and pages stay; a card-writing reading job (a later step of ADR 0167) must build cards
--   again, and a person's checks are lost.
-- backup: snapshot first (RDS: aws rds create-db-snapshot; elsewhere pg_dump -Fc); the snapshot is the only way back.
-- order: put back the server build from before 0087 first; the build that ships with it reads these columns.
BEGIN;
SET LOCAL lock_timeout = '5s';

DROP INDEX IF EXISTS document_chunk_card_idx;
DROP TRIGGER IF EXISTS document_chunk_card_machines ON document_chunk;
DROP FUNCTION IF EXISTS document_chunk_card_machines_check();
ALTER TABLE document_chunk
  DROP CONSTRAINT IF EXISTS document_chunk_card_blocked,
  DROP CONSTRAINT IF EXISTS document_chunk_card_checked,
  DROP CONSTRAINT IF EXISTS document_chunk_card_none,
  DROP CONSTRAINT IF EXISTS document_chunk_card_kind,
  DROP CONSTRAINT IF EXISTS document_chunk_card_checked_login_tenant_fk,
  DROP COLUMN IF EXISTS card_checked_at,
  DROP COLUMN IF EXISTS card_checked_by_login_id,
  DROP COLUMN IF EXISTS card_machine_ids,
  DROP COLUMN IF EXISTS card_blocked,
  DROP COLUMN IF EXISTS card_status,
  DROP COLUMN IF EXISTS card;

DO $$
BEGIN
  IF to_regclass('public.schema_migration') IS NOT NULL THEN
    DELETE FROM schema_migration WHERE filename = '0087_repair_cards.sql';
  END IF;
END $$;
COMMIT;
