-- Revert of 0035_roster_rules.sql (ADR 0100).
-- destructive-approved: drops `position.category`, `position.team`, `person.two_machines_long`, the period and lock
--   columns of `plan_snapshot` (every lock and its period), and the three triggers with their functions. Placements and
--   saved plans stay.
-- backup: snapshot first (RDS: aws rds create-db-snapshot; elsewhere pg_dump -Fc).
BEGIN;
SET LOCAL lock_timeout = '5s';

DROP TRIGGER plan_snapshot_lock_guard ON plan_snapshot;
DROP FUNCTION plan_snapshot_lock_guard();
DROP INDEX plan_snapshot_locked_idx;
ALTER TABLE plan_snapshot
  DROP CONSTRAINT plan_snapshot_locker_tenant_fk,
  DROP CONSTRAINT plan_snapshot_lock_needs,
  DROP CONSTRAINT plan_snapshot_lock_pair,
  DROP CONSTRAINT plan_snapshot_period,
  DROP COLUMN locked_by_person_id,
  DROP COLUMN locked_at,
  DROP COLUMN valid_to,
  DROP COLUMN valid_from;

DROP TRIGGER placement_no_double_booking ON placement;
DROP FUNCTION placement_no_double_booking();

DROP TRIGGER person_erased_scrubs_roster ON person;
DROP FUNCTION person_erased_scrub_roster();
ALTER TABLE person
  DROP CONSTRAINT person_two_machines_long_needs_two,
  DROP COLUMN two_machines_long;

DROP INDEX position_team_idx;
ALTER TABLE position
  DROP COLUMN team,
  DROP COLUMN category;

-- Forget the file in the runner's ledger, so the next run applies it again.
DO $$
BEGIN
  IF to_regclass('public.schema_migration') IS NOT NULL THEN
    DELETE FROM schema_migration WHERE filename = '0035_roster_rules.sql';
  END IF;
END $$;

COMMIT;
