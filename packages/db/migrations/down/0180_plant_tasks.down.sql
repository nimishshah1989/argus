-- Revert of 0180_plant_tasks.sql (ADR 0450).
-- destructive-approved: drops every repeating task's rule and template, and the task link and detail on each task's
--   ticket. The tickets themselves, their history, crew and chat stay; their channel is turned back into `desk`.
-- backup: snapshot first (RDS: aws rds create-db-snapshot; elsewhere pg_dump -Fc); the snapshot is the only way back.
-- order: put back the server build from before 0180 first; the build that ships with it reads these columns.
BEGIN;
SET LOCAL lock_timeout = '5s';

UPDATE ticket SET raised_channel = 'desk' WHERE raised_channel = 'task';
ALTER TABLE ticket DROP CONSTRAINT ticket_raised_channel_check;
ALTER TABLE ticket ADD CONSTRAINT ticket_raised_channel_check
  CHECK (raised_channel IN ('floor', 'desk', 'whatsapp', 'qr', 'import', 'backfill', 'pm', 'inspection'));
DROP INDEX IF EXISTS ticket_task_series_day_unique;
ALTER TABLE ticket
  DROP CONSTRAINT IF EXISTS ticket_task_series_tenant_fk,
  DROP COLUMN IF EXISTS task_series_id,
  DROP COLUMN IF EXISTS task_detail;
DROP TABLE IF EXISTS task_series;

DO $$
BEGIN
  IF to_regclass('public.schema_migration') IS NOT NULL THEN
    DELETE FROM schema_migration WHERE filename = '0180_plant_tasks.sql';
  END IF;
END $$;
COMMIT;
