-- Migration 0180: plant tasks, one-off or repeating like a calendar event, not tied to a machine (ADR 0450).
-- A task (kaizen, tooling, cleaning, 5S, a safety round) is an ordinary work-request ticket (kind `general`, a `WR-`
-- number) raised through a new channel, `task`, so it has the ticket's start, pause, close, crew, chat, photos, voice
-- notes and history, and every machine figure can leave it out by that one channel. What a ticket cannot hold is a
-- repeat: `task_series` keeps the calendar rule and the template, and each day's task is raised from it as its own
-- ticket, pointing back with `ticket.task_series_id`. A day's ticket is unique per series, so a second run of the
-- nightly job adds nothing. `ticket.task_detail` is the category, checklist (answered in place), photo and sign-off
-- flags and due time the task was raised with, copied in so an old task still reads as it was asked.
-- Dated in packages/db/test/isolation.test.ts: a repeat and its template are not a ticket (no day, no status, no
-- history) and cannot live in `setting` (one row per series, read by day by the nightly job, a foreign key from ticket).
-- approved-by: ADR 0450 and the PR review on this file (Nimish, thread "Plan tasks not linked to machines", 1 Jan 2027
--   08:28 UTC: "we should create an ability within a task itself to schedule it, recurrence etc. like we have in a
--   calendar"). Additive: one table, two nullable columns on `ticket`, one wider channel CHECK.
-- backup: none needed, no existing row changes. Revert: packages/db/migrations/down/0180_plant_tasks.down.sql.
BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE TABLE task_series (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 2 AND 200),
  location text CHECK (location IS NULL OR char_length(location) <= 120),
  -- { category, checklist: [{ id, label }], needsPhoto, needsCheck, dueTime } (packages/shared/src/plant-tasks.ts).
  detail jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(detail) = 'object'),
  assignee_person_id uuid,
  backup_person_id uuid,
  starts_on date NOT NULL,
  -- The calendar's Repeat box: { every: day|week|month, interval, days?, on?, ends, except? } (same file).
  repeat jsonb NOT NULL CHECK (jsonb_typeof(repeat) = 'object'),
  -- The last plant day the nightly job has raised; the next run starts the day after.
  raised_through date,
  -- Set when the series is stopped or split ("this and all future ones"): no day on or after it is raised.
  stopped_on date,
  -- The series this one was split from, so the history of a changed routine reads as one line.
  split_from_id uuid,
  created_by_login_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT task_series_tenant_id_unique UNIQUE (tenant_id, id),
  CONSTRAINT task_series_assignee_tenant_fk FOREIGN KEY (tenant_id, assignee_person_id)
    REFERENCES person (tenant_id, id) ON DELETE RESTRICT,
  CONSTRAINT task_series_backup_tenant_fk FOREIGN KEY (tenant_id, backup_person_id)
    REFERENCES person (tenant_id, id) ON DELETE RESTRICT,
  CONSTRAINT task_series_login_tenant_fk FOREIGN KEY (tenant_id, created_by_login_id)
    REFERENCES login (tenant_id, id) ON DELETE RESTRICT,
  CONSTRAINT task_series_split_tenant_fk FOREIGN KEY (tenant_id, split_from_id)
    REFERENCES task_series (tenant_id, id) ON DELETE RESTRICT
);
-- The nightly job reads the series still running.
CREATE INDEX task_series_running_idx ON task_series (tenant_id) WHERE stopped_on IS NULL;

ALTER TABLE task_series ENABLE ROW LEVEL SECURITY;
ALTER TABLE task_series FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON task_series
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
GRANT SELECT, INSERT, UPDATE ON task_series TO app_user;
GRANT SELECT ON task_series TO app_backup;
CREATE POLICY backup_read ON task_series FOR SELECT TO app_backup USING (true);

ALTER TABLE ticket
  ADD COLUMN task_series_id uuid,
  ADD COLUMN task_detail jsonb
    CONSTRAINT ticket_task_detail_object CHECK (task_detail IS NULL OR jsonb_typeof(task_detail) = 'object'),
  ADD CONSTRAINT ticket_task_series_tenant_fk FOREIGN KEY (tenant_id, task_series_id)
    REFERENCES task_series (tenant_id, id) ON DELETE RESTRICT;
-- One ticket per series and day: the nightly job may run twice, and "this one only" may raise a day early.
CREATE UNIQUE INDEX ticket_task_series_day_unique ON ticket (tenant_id, task_series_id, task_expected_on)
  WHERE task_series_id IS NOT NULL;

ALTER TABLE ticket DROP CONSTRAINT ticket_raised_channel_check;
ALTER TABLE ticket ADD CONSTRAINT ticket_raised_channel_check
  CHECK (raised_channel IN ('floor', 'desk', 'whatsapp', 'qr', 'import', 'backfill', 'pm', 'inspection', 'task'));

COMMIT;
