-- Migration 0130: reports from inside the app (ADR 0285).
-- Anyone signed in (the wall board aside) can report a problem, ask for something new or ask for a change, with up
-- to three pictures. The report is kept here first and sent to the team's private GitHub repository afterwards, by a
-- worker that retries until GitHub has it, so a report survives a GitHub outage, a missing key or a public repository.
-- A sent report keeps its issue number; an unsent one is never deleted by the app.
-- Who reported is a login and a person id, never a name: the name is read when the issue is written. The pictures
-- are kept in the row (at most three, each at most 1.5 MB, checked in the server), so a report is one row to carry.
-- Dated in packages/db/test/isolation.test.ts: a report about the app is not a ticket (no machine, no crew, no SLA),
-- not a chat message (it must wait for a worker and remember the issue it became), so it fits no existing table
-- (ADR 0285 says why).
-- approved-by: ADR 0285 and the PR review on this file (thread "Add report-a-bug button", 22 Dec 2026).
--   Additive: one table; no existing row is read, rewritten or removed.
-- backup: none needed, no existing row changes. Revert: packages/db/migrations/down/0130_feedback_report.down.sql.
BEGIN;

CREATE TABLE feedback_report (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('bug', 'feature', 'change')),
  description text NOT NULL CHECK (length(btrim(description)) BETWEEN 3 AND 4000),
  -- Where the person was and what they used, filled by the app and shown to them before they send.
  page text CHECK (page IS NULL OR length(page) BETWEEN 1 AND 500),
  device text CHECK (device IS NULL OR length(device) BETWEEN 1 AND 300),
  app_version text CHECK (app_version IS NULL OR length(app_version) BETWEEN 1 AND 64),
  role text NOT NULL CHECK (length(role) BETWEEN 1 AND 40),
  reporter_login_id uuid,
  reporter_person_id uuid,
  -- The phone's own key for this report, so a retried send never files it twice.
  client_key text NOT NULL CHECK (client_key ~ '^[A-Za-z0-9_-]{8,64}$'),
  shots bytea[] NOT NULL DEFAULT '{}' CHECK (cardinality(shots) <= 3),
  shot_types text[] NOT NULL DEFAULT '{}'
    CHECK (cardinality(shot_types) = cardinality(shots) AND shot_types <@ ARRAY['image/jpeg', 'image/png', 'image/webp']),
  -- queued: waiting for GitHub (no key yet, GitHub down, or the repository is not private); sent: an issue exists.
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'sent')),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  last_error text CHECK (last_error IS NULL OR length(last_error) <= 300),
  issue_number integer CHECK (issue_number IS NULL OR issue_number > 0),
  issue_url text CHECK (issue_url IS NULL OR issue_url ~ '^https://github\.com/'),
  sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT feedback_report_sent CHECK ((status = 'sent') = (issue_number IS NOT NULL AND sent_at IS NOT NULL)),
  CONSTRAINT feedback_report_tenant_id_unique UNIQUE (tenant_id, id),
  CONSTRAINT feedback_report_client_key_unique UNIQUE (tenant_id, client_key),
  CONSTRAINT feedback_report_person_tenant_fk FOREIGN KEY (tenant_id, reporter_person_id)
    REFERENCES person (tenant_id, id) ON DELETE SET NULL (reporter_person_id),
  CONSTRAINT feedback_report_login_tenant_fk FOREIGN KEY (tenant_id, reporter_login_id)
    REFERENCES login (tenant_id, id) ON DELETE SET NULL (reporter_login_id)
);
CREATE INDEX feedback_report_due_idx ON feedback_report (next_attempt_at) WHERE status = 'queued';
CREATE INDEX feedback_report_login_idx ON feedback_report (tenant_id, reporter_login_id, created_at DESC);

ALTER TABLE feedback_report ENABLE ROW LEVEL SECURITY;
ALTER TABLE feedback_report FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON feedback_report
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
GRANT SELECT, INSERT, UPDATE ON feedback_report TO app_user;
GRANT SELECT ON feedback_report TO app_backup;
CREATE POLICY backup_read ON feedback_report FOR SELECT TO app_backup USING (true);

COMMIT;
