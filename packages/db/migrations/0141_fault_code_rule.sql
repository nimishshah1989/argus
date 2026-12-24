-- Migration 0141: word rules the part and fault reader learns from people's checks (ADR 0331).
-- When technicians keep correcting the same suggestion (the same word read as one code, changed to another), the app
-- drafts a word rule: "this word means this code". The draft is tested on every breakdown people already checked and
-- shown with how many it would fix and how many it would break. It takes effect only once a named person at the plant
-- approves it; a rejected draft is kept so the app never offers it again. One row is one decision, never a draft:
-- drafts are worked out from the checks each time, so they always match the newest checks.
-- Dated in packages/db/test/isolation.test.ts: who decided, when, and the test figures they saw must be kept with the
-- rule, which `list_item` (code, label, sort) cannot hold; no other table holds a decision about the reader.
-- approved-by: ADR 0331 and the PR review on this file (thread "Build part and fault codes", Nimish 24 Dec 2026:
--   "ensure that the colour coding and learning loop as you described is built and tested").
--   Additive: one table; no existing row is read, rewritten or removed.
-- backup: none needed, no existing row changes. Revert: packages/db/migrations/down/0141_fault_code_rule.down.sql.
BEGIN;

CREATE TABLE fault_code_rule (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('system', 'part', 'fault', 'action')),
  -- The word as the glossary normalises it (lower case, spellings folded), one or two words.
  word text NOT NULL CHECK (word ~ '^[a-z0-9\u0a80-\u0aff]+( [a-z0-9\u0a80-\u0aff]+)?$' AND char_length(word) BETWEEN 3 AND 40),
  code text NOT NULL CHECK (char_length(code) BETWEEN 1 AND 20),
  decision text NOT NULL CHECK (decision IN ('approved', 'rejected')),
  decided_by_person_id uuid NOT NULL,
  decided_at timestamptz NOT NULL DEFAULT now(),
  -- What the person saw when deciding: corrections behind the draft, the people who made them, and the test on
  -- breakdowns already checked (how many it would have fixed, broken, and how many it was tried on).
  corrections integer NOT NULL CHECK (corrections >= 0),
  people integer NOT NULL CHECK (people >= 0),
  replay_fixes integer NOT NULL CHECK (replay_fixes >= 0),
  replay_breaks integer NOT NULL CHECK (replay_breaks >= 0),
  replay_checked integer NOT NULL CHECK (replay_checked >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fault_code_rule_once UNIQUE (tenant_id, kind, word, code),
  CONSTRAINT fault_code_rule_tenant_id_unique UNIQUE (tenant_id, id),
  CONSTRAINT fault_code_rule_person_tenant_fk FOREIGN KEY (tenant_id, decided_by_person_id)
    REFERENCES person (tenant_id, id)
);
-- An approved word reads as one code of its kind only.
CREATE UNIQUE INDEX fault_code_rule_one_approved ON fault_code_rule (tenant_id, kind, word)
  WHERE decision = 'approved';

ALTER TABLE fault_code_rule ENABLE ROW LEVEL SECURITY;
ALTER TABLE fault_code_rule FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON fault_code_rule
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
GRANT SELECT, INSERT, UPDATE ON fault_code_rule TO app_user;
GRANT SELECT ON fault_code_rule TO app_backup;
CREATE POLICY backup_read ON fault_code_rule FOR SELECT TO app_backup USING (true);

COMMIT;
