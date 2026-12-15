-- Revert of 0036_plan_lock_whole.sql (ADR 0100): the lock guard as 0035 wrote it.
-- backup: none needed, no data is touched: one function is replaced and the ledger forgets this file.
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
  IF TG_OP = 'UPDATE' AND OLD.locked_at IS NOT NULL AND NEW.locked_at IS NOT NULL
     AND (NEW.placements IS DISTINCT FROM OLD.placements OR NEW.valid_from IS DISTINCT FROM OLD.valid_from
          OR NEW.valid_to IS DISTINCT FROM OLD.valid_to OR NEW.name IS DISTINCT FROM OLD.name) THEN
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

DO $$
BEGIN
  IF to_regclass('public.schema_migration') IS NOT NULL THEN
    DELETE FROM schema_migration WHERE filename = '0036_plan_lock_whole.sql';
  END IF;
END $$;

COMMIT;
