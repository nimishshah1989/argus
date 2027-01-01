-- Migration 0086: the manual library — scanned manuals read on our own server, checked, searchable in any language (ADR 0166).
-- 0085 kept manuals with a text layer only and searched them with English word search. Real manuals are photocopier
-- scans, often in machine-translated English, and the floor asks in Hindi and Gujarati. This migration adds:
--   1. `vector` (pgvector): a passage's meaning as 1,024 numbers, searched beside the existing word search.
--   2. On `document`: the machine models it serves (`model_keys`, the keys of 0125's `machine_model`, one manual often
--      covering a family such as FMH-500/630), its kind, reading progress, the plant's word pairs for it, the model that
--      made its vectors, and who checked its reading.
--   3. On `document_chunk`: its kind (`passage`, or an `alarm` / `signal` row of the manual's own tables, found by its
--      code without any AI), the code, the vector, and `restricted` for passages that tell how to switch off a guard or
--      interlock: those are never shown to a question or sent to the AI.
--   4. One new table, `document_page`: how each page was read (text, scan, drawing), its text, how sure the reader was, the codes
--      two different readers agreed on and the ones only one reader saw (a page with those waits for a person to check it
--      against the picture), and the page picture itself, upright, for "View page".
-- Dated in packages/db/test/isolation.test.ts: a page's reading and picture belong to a page, not to a passage (a page
-- has 0 to many passages, a drawing has none), and no existing table holds a page (ADR 0166 says why).
-- approved-by: ADR 0166 and the PR review on this file (thread "Build Ask the manual", 1 Jan 2027).
--   Additive: one extension, one table, new columns with defaults, one CHECK on `document` replaced by a wider one; no
--   existing row is read, rewritten or removed.
-- backup: none needed, no existing row changes. Revert: packages/db/migrations/down/0086_manual_library.down.sql.
BEGIN;

-- 1. Meaning search. RDS for PostgreSQL 16 ships pgvector; the migrating login (the database owner) may create it.
CREATE EXTENSION IF NOT EXISTS vector;

-- 2. A manual serves the models in `model_keys` (0125's `machine_model.model_key`: capitals and digits only), its old
-- make and model text, or one machine.
ALTER TABLE document
  ADD COLUMN model_keys text[] NOT NULL DEFAULT '{}'
    CHECK (cardinality(model_keys) <= 20 AND array_to_string(model_keys, ',') ~ '^([A-Z0-9]{1,80}(,[A-Z0-9]{1,80})*)?$'),
  ADD COLUMN kind text
    CHECK (kind IS NULL OR kind IN ('troubleshooting', 'electrical', 'operation', 'maintenance', 'parts', 'other')),
  ADD COLUMN pages_read integer NOT NULL DEFAULT 0 CHECK (pages_read >= 0),
  -- {"knife arm": "ATC arm", ...}: the manual's own words and the plant's words for the same thing, approved by a person.
  ADD COLUMN words jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(words) = 'object'),
  ADD COLUMN embed_model text CHECK (embed_model IS NULL OR length(embed_model) <= 80),
  ADD COLUMN checked_by_login_id uuid,
  ADD COLUMN checked_at timestamptz,
  ADD CONSTRAINT document_checked_login_tenant_fk FOREIGN KEY (tenant_id, checked_by_login_id)
    REFERENCES login (tenant_id, id) ON DELETE SET NULL (checked_by_login_id);
ALTER TABLE document DROP CONSTRAINT document_for;
ALTER TABLE document ADD CONSTRAINT document_for
  CHECK (machine_id IS NOT NULL OR (make IS NOT NULL AND model IS NOT NULL) OR cardinality(model_keys) > 0);
CREATE INDEX document_model_keys_idx ON document USING gin (model_keys) WHERE replaced_at IS NULL;

-- 3. Passages, alarm rows and signal rows.
ALTER TABLE document_chunk
  ADD COLUMN kind text NOT NULL DEFAULT 'passage' CHECK (kind IN ('passage', 'alarm', 'signal')),
  ADD COLUMN code text CHECK (code IS NULL OR code ~ '^[A-Z0-9][A-Z0-9.:/-]{0,39}$'),
  ADD COLUMN embedding vector(1024),
  ADD COLUMN restricted boolean NOT NULL DEFAULT false,
  ADD CONSTRAINT document_chunk_code_kind CHECK ((kind = 'passage') = (code IS NULL));
CREATE INDEX document_chunk_code_idx ON document_chunk (tenant_id, code) WHERE code IS NOT NULL;
-- No approximate (HNSW) index: a search is always narrowed to the few manuals of one machine model first, so an exact
-- scan of those passages is both exact and fast; an approximate index with that filter would miss rows.

-- 4. One page of a manual as it was read.
CREATE TABLE document_page (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  document_id uuid NOT NULL,
  page integer NOT NULL CHECK (page >= 1),
  kind text NOT NULL CHECK (kind IN ('text', 'scan', 'drawing', 'blank')),
  rotation smallint NOT NULL DEFAULT 0 CHECK (rotation IN (0, 90, 180, 270)),
  -- The first reader's mean word confidence, 0 to 1; null for a page with a text layer.
  confidence real CHECK (confidence IS NULL OR (confidence >= 0 AND confidence <= 1)),
  -- The page's text as read (markdown, tables kept), so passages can be cut again without reading the page again.
  body text NOT NULL DEFAULT '' CHECK (length(body) <= 200000),
  codes text[] NOT NULL DEFAULT '{}' CHECK (cardinality(codes) <= 400),
  unsure text[] NOT NULL DEFAULT '{}' CHECK (cardinality(unsure) <= 400),
  status text NOT NULL DEFAULT 'ok' CHECK (status IN ('ok', 'check', 'checked')),
  checked_by_login_id uuid,
  checked_at timestamptz,
  image bytea CHECK (image IS NULL OR octet_length(image) <= 786432),
  image_type text CHECK (image_type IS NULL OR image_type IN ('image/webp', 'image/jpeg', 'image/png')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT document_page_unique UNIQUE (tenant_id, document_id, page),
  CONSTRAINT document_page_image_type CHECK ((image IS NULL) = (image_type IS NULL)),
  CONSTRAINT document_page_document_tenant_fk FOREIGN KEY (tenant_id, document_id)
    REFERENCES document (tenant_id, id) ON DELETE CASCADE,
  CONSTRAINT document_page_login_tenant_fk FOREIGN KEY (tenant_id, checked_by_login_id)
    REFERENCES login (tenant_id, id) ON DELETE SET NULL (checked_by_login_id)
);
CREATE INDEX document_page_check_idx ON document_page (tenant_id, document_id) WHERE status = 'check';

ALTER TABLE document_page ENABLE ROW LEVEL SECURITY;
ALTER TABLE document_page FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON document_page
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
-- A re-read replaces a manual's pages.
GRANT SELECT, INSERT, UPDATE, DELETE ON document_page TO app_user;
GRANT SELECT ON document_page TO app_backup;
CREATE POLICY backup_read ON document_page FOR SELECT TO app_backup USING (true);

COMMIT;
