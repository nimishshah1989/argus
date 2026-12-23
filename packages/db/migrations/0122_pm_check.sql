-- Migration 0122: the checks ticked at the machine (ADR 0278, Bhaven's PM30).
-- A PM type the operator does, or one that comes round every few days, has no planned date and no job (0121). This table
-- keeps that it was done: which machine and type, the plant's day, who ticked it, and each point as OK or not. The point's
-- words are copied in, so an old check still reads as it was asked after the type's points change.
-- One row per machine, type and day: a second press the same day adds nothing. The plan's own `last_done_on` moves with
-- it, so the next due day stays one rule for checks and jobs.
-- No free text: a point is OK or it is not, and what is wrong goes in an ordinary report. So nothing here names a person
-- but the id, and erasing a person needs no clean-up in this table.
-- A table, not a column (D17): one row per machine and day cannot live in a list on the plan.
-- approved-by: ADR 0278 (Nimish's card "Approve all four", 23 Dec 2026) and the PR review on this file. Additive.
-- backup: none needed, no existing row changes. Revert: packages/db/migrations/down/0122_pm_check.down.sql.
BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE TABLE pm_check (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  machine_id uuid NOT NULL,
  pm_type_id uuid NOT NULL,
  done_on date NOT NULL,
  by_person_id uuid NOT NULL,
  -- [{ "id": "1", "label": "Oil level", "ok": true }]
  points jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(points) = 'array'),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT pm_check_tenant_id_unique UNIQUE (tenant_id, id),
  CONSTRAINT pm_check_machine_tenant_fk FOREIGN KEY (tenant_id, machine_id)
    REFERENCES machine (tenant_id, id) ON DELETE RESTRICT,
  CONSTRAINT pm_check_type_tenant_fk FOREIGN KEY (tenant_id, pm_type_id)
    REFERENCES pm_type (tenant_id, id) ON DELETE RESTRICT,
  CONSTRAINT pm_check_person_tenant_fk FOREIGN KEY (tenant_id, by_person_id)
    REFERENCES person (tenant_id, id) ON DELETE RESTRICT
);
-- The day's list and the calendar read by day; the unique key also finds a machine's last check of a type.
CREATE UNIQUE INDEX pm_check_once_a_day ON pm_check (tenant_id, machine_id, pm_type_id, done_on);
CREATE INDEX pm_check_day_idx ON pm_check (tenant_id, done_on);

ALTER TABLE pm_check ENABLE ROW LEVEL SECURITY;
ALTER TABLE pm_check FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON pm_check
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
GRANT SELECT, INSERT, UPDATE, DELETE ON pm_check TO app_user;
GRANT SELECT ON pm_check TO app_backup;
CREATE POLICY backup_read ON pm_check FOR SELECT TO app_backup USING (true);

COMMIT;
