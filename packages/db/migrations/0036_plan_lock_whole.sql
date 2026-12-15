-- Migration 0036: a locked plan is locked whole (ADR 0100; PR 951 review). 0035's guard refused a change of a locked
-- plan's placements, period and name only, and only while the lock stayed on: its totals and its approval could still
-- be rewritten, and one UPDATE could take the lock off and change the plan in the same breath. Now, on a locked row,
-- an UPDATE may change the lock itself (`locked_at`, `locked_by_person_id`) and `updated_at`, and nothing else.
-- Apply with scripts/migrate.ts, not raw psql (D24 point 4): the runner owns the transaction.
-- approved-by: ADR 0100 and the PR review on this file. Additive: one function is replaced, no row is touched.
-- backup: none needed for the up (no data changes). Revert: down/0036_plan_lock_whole.down.sql puts 0035's guard back.
BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE OR REPLACE FUNCTION plan_snapshot_lock_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.locked_at IS NOT NULL THEN
      RAISE EXCEPTION 'plan_snapshot: a locked plan cannot be removed; unlock it first'
        USING ERRCODE = '23514', CONSTRAINT = 'plan_snapshot_locked';
    END IF;
    RETURN OLD;
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.locked_at IS NOT NULL
     AND (to_jsonb(NEW) - 'locked_at' - 'locked_by_person_id' - 'updated_at')
         IS DISTINCT FROM (to_jsonb(OLD) - 'locked_at' - 'locked_by_person_id' - 'updated_at') THEN
    RAISE EXCEPTION 'plan_snapshot: a locked plan cannot be changed; unlock it first'
      USING ERRCODE = '23514', CONSTRAINT = 'plan_snapshot_locked';
  END IF;
  IF NEW.locked_at IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(hashtextextended('plan_lock|' || NEW.tenant_id::text, 35));
    IF EXISTS (
      SELECT 1 FROM plan_snapshot s
      WHERE s.tenant_id = NEW.tenant_id AND s.id <> NEW.id AND s.locked_at IS NOT NULL
        AND s.valid_from <= NEW.valid_to AND s.valid_to >= NEW.valid_from
    ) THEN
      RAISE EXCEPTION 'plan_snapshot: another locked plan already covers one of these days'
        USING ERRCODE = '23P01', CONSTRAINT = 'plan_snapshot_locked_overlap';
    END IF;
  END IF;
  RETURN NEW;
END $$;

COMMIT;
