-- Migration 0085: machine manuals that answer floor questions (ADR 0165).
-- A plant uploads a machine's manual once. Its PDF is kept in a `file` row of kind 'manual' (until files move to S3,
-- as a logo or a shared document already is). The server takes out the text page by page and cuts it into passages
-- (`document_chunk`) that Postgres can search. A question asked on a machine or a ticket (`document_question`) is
-- answered from those passages only, through the AI job (`ai_suggestion`, feature 'manual_answer'); a ticket's
-- "From the manual" points use the same job (feature 'manual_hint') and need no table.
-- `document` and `document_chunk` are the two tables D17 kept for manuals (ticket 60). `document_question` is new and
-- dated in packages/db/test/isolation.test.ts: a question exists without a conversation, carries whether it helped,
-- and is erased on its own rule, so it fits no existing table (ADR 0165 says why not `message`).
-- approved-by: ADR 0165 and the PR review on this file (thread "Make machine manuals answer floor questions", 15 Dec).
--   Additive: three tables, one trigger on `person`, two CHECK rules on `file` replaced by wider ones; no existing row
--   is read, rewritten or removed.
-- backup: none needed, no existing row changes. Revert: packages/db/migrations/down/0085_manuals.down.sql.
BEGIN;

-- 1. A manual's PDF may be kept in its file row, up to 50 MB (a 400-page scanned manual is about that size).
ALTER TABLE file DROP CONSTRAINT file_kind_check;
ALTER TABLE file ADD CONSTRAINT file_kind_check
  CHECK (kind IN ('pdf', 'photo', 'voice', 'signature', 'import', 'logo', 'document', 'manual'));
ALTER TABLE file DROP CONSTRAINT file_content_kinds;
ALTER TABLE file ADD CONSTRAINT file_content_kinds CHECK (
  content IS NULL
  OR (kind = 'logo' AND octet_length(content) <= 262144)
  OR (kind IN ('photo', 'document') AND octet_length(content) <= 10485760)
  OR (kind = 'voice' AND octet_length(content) <= 524288)
  OR (kind = 'manual' AND octet_length(content) <= 52428800)
);

-- 2. One uploaded manual. It serves every machine of one make and model, or one machine when it is unique to it.
-- A newer upload for the same machines sets `replaced_at` on the older one; replaced manuals are no longer searched.
CREATE TABLE document (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  file_id uuid NOT NULL,
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 120),
  make text CHECK (make IS NULL OR length(btrim(make)) BETWEEN 1 AND 80),
  model text CHECK (model IS NULL OR length(btrim(model)) BETWEEN 1 AND 80),
  machine_id uuid,
  status text NOT NULL DEFAULT 'reading' CHECK (status IN ('reading', 'ready', 'failed')),
  problem text CHECK (problem IS NULL OR length(problem) <= 300),
  pages integer NOT NULL DEFAULT 0 CHECK (pages >= 0),
  text_pages integer NOT NULL DEFAULT 0 CHECK (text_pages >= 0 AND text_pages <= pages),
  replaced_at timestamptz,
  uploaded_by_login_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT document_for CHECK (machine_id IS NOT NULL OR (make IS NOT NULL AND model IS NOT NULL)),
  CONSTRAINT document_tenant_id_unique UNIQUE (tenant_id, id),
  CONSTRAINT document_file_tenant_fk FOREIGN KEY (tenant_id, file_id) REFERENCES file (tenant_id, id),
  CONSTRAINT document_machine_tenant_fk FOREIGN KEY (tenant_id, machine_id) REFERENCES machine (tenant_id, id),
  CONSTRAINT document_login_tenant_fk FOREIGN KEY (tenant_id, uploaded_by_login_id)
    REFERENCES login (tenant_id, id) ON DELETE SET NULL (uploaded_by_login_id)
);
CREATE INDEX document_model_idx ON document (tenant_id, lower(make), lower(model)) WHERE replaced_at IS NULL;
CREATE INDEX document_machine_idx ON document (tenant_id, machine_id) WHERE machine_id IS NOT NULL;

-- 3. One searchable passage: a page, or part of a long page, with the heading it falls under. `search` is built by
-- Postgres from the heading (ranked higher) and the text. English rules: manuals are read in English here; a code
-- such as SV0401 stays one word under them.
CREATE TABLE document_chunk (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  document_id uuid NOT NULL,
  page integer NOT NULL CHECK (page >= 1),
  seq integer NOT NULL CHECK (seq >= 0),
  section text CHECK (section IS NULL OR length(section) <= 200),
  body text NOT NULL CHECK (length(body) BETWEEN 1 AND 8000),
  search tsvector GENERATED ALWAYS AS (
    setweight(to_tsvector('english'::regconfig, coalesce(section, '')), 'A')
    || setweight(to_tsvector('english'::regconfig, body), 'B')
  ) STORED,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT document_chunk_seq_unique UNIQUE (tenant_id, document_id, seq),
  CONSTRAINT document_chunk_document_tenant_fk FOREIGN KEY (tenant_id, document_id)
    REFERENCES document (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX document_chunk_search_idx ON document_chunk USING gin (search);
CREATE INDEX document_chunk_page_idx ON document_chunk (tenant_id, document_id, page);

-- 4. One question asked of the manuals of a machine, on its page or on a ticket. The answer is the `ai_suggestion` row
-- with subject ('document_question', id). `helped` is the asker's own yes or no, which becomes the test set.
CREATE TABLE document_question (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  machine_id uuid NOT NULL,
  ticket_id uuid,
  question text NOT NULL CHECK (length(btrim(question)) BETWEEN 3 AND 500),
  asked_by_login_id uuid,
  helped boolean,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT document_question_tenant_id_unique UNIQUE (tenant_id, id),
  CONSTRAINT document_question_machine_tenant_fk FOREIGN KEY (tenant_id, machine_id) REFERENCES machine (tenant_id, id),
  CONSTRAINT document_question_ticket_tenant_fk FOREIGN KEY (tenant_id, ticket_id)
    REFERENCES ticket (tenant_id, id) ON DELETE CASCADE,
  CONSTRAINT document_question_login_tenant_fk FOREIGN KEY (tenant_id, asked_by_login_id)
    REFERENCES login (tenant_id, id) ON DELETE SET NULL (asked_by_login_id)
);
CREATE INDEX document_question_machine_idx ON document_question (tenant_id, machine_id, created_at DESC);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['document', 'document_chunk', 'document_question'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format($p$CREATE POLICY tenant_isolation ON %I
      USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
      WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)$p$, t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE ON %I TO app_user', t);
    EXECUTE format('GRANT SELECT ON %I TO app_backup', t);
    EXECUTE format('CREATE POLICY backup_read ON %I FOR SELECT TO app_backup USING (true)', t);
  END LOOP;
END $$;
-- A re-read replaces a manual's passages.
GRANT DELETE ON document_chunk TO app_user;

-- 5. Erased stays erased: an erased person's name, short name, number and own usernames are replaced in every question
-- of the plant, with the whole-word rule of 0017's `person_erased_scrub_work`. Runs as the router role, as that does.
GRANT SELECT (tenant_id, question), UPDATE (question, updated_at) ON document_question TO app_router;
CREATE POLICY router_definer ON document_question TO app_router USING (true) WITH CHECK (true);
CREATE FUNCTION person_erased_scrub_questions() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE pat text;
BEGIN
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
    UPDATE document_question
      SET question = left(regexp_replace(question, pat, 'Former staff', 'gi'), 500), updated_at = now()
    WHERE tenant_id = OLD.tenant_id AND question ~* pat;
  END IF;
  RETURN NEW;
END $$;
ALTER FUNCTION person_erased_scrub_questions() OWNER TO app_router;
REVOKE ALL ON FUNCTION person_erased_scrub_questions() FROM PUBLIC;
CREATE TRIGGER person_erased_scrubs_questions BEFORE UPDATE OF erasure_hash ON person
  FOR EACH ROW WHEN (OLD.erasure_hash IS NULL AND NEW.erasure_hash IS NOT NULL)
  EXECUTE FUNCTION person_erased_scrub_questions();

COMMIT;
