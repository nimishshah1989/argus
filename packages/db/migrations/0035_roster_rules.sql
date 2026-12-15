-- Migration 0035: what the manpower planner needs beyond 0017 (ADR 0100). No new table: two columns on `position`,
-- one on `person`, four on `plan_snapshot`, and three triggers.
--   `position.category`      staff, setter, operator, finishing or support: coverage counts operator posts only.
--   `position.team`          production or maintenance: maintenance crews are planned on the same board.
--   `person.two_machines_long`  the person agreed to two machines on a 10 or 12 hour shift too, not only on a standard one.
--   `plan_snapshot.valid_from/valid_to/locked_at/locked_by_person_id`  a plan locked for a period of days.
--   `placement_no_double_booking`  no write can put a person on two positions in one shift, unless they agreed to two
--                                  machines, both stand in one cell, and the hours are what they agreed to.
--   `plan_snapshot_lock_guard`     a locked plan cannot be edited or removed, and two locked plans never share a day.
-- Apply with scripts/migrate.ts, not raw psql (D24 point 4): the runner owns the transaction.
-- approved-by: ADR 0100 and the PR review on this file. The up is additive: no row is rewritten and nothing is removed.
-- backup: full snapshot first (RDS: aws rds create-db-snapshot; elsewhere pg_dump -Fc). Revert:
--   packages/db/migrations/down/0035_roster_rules.down.sql (it removes the seven columns with what they hold).

BEGIN;

-- A stuck deploy must fail, not queue behind a long transaction and block the app behind it.
SET LOCAL lock_timeout = '5s';

-- ---------------------------------------------------------------------------------------------------------------------
-- 1. Positions: what kind of post, and whose.
-- ---------------------------------------------------------------------------------------------------------------------
ALTER TABLE position ADD COLUMN category text NOT NULL DEFAULT 'operator'
  CHECK (category IN ('staff', 'setter', 'operator', 'finishing', 'support'));
ALTER TABLE position ADD COLUMN team text NOT NULL DEFAULT 'production'
  CHECK (team IN ('production', 'maintenance'));
CREATE INDEX position_team_idx ON position (tenant_id, team, cell, sort);

-- ---------------------------------------------------------------------------------------------------------------------
-- 2. Two machines on a long shift. `two_machines` (0017) is "agreed to run two machines"; this says whether that also
-- holds on a 10 or 12 hour shift. NULL is "not asked". It cannot be true unless `two_machines` is.
-- ---------------------------------------------------------------------------------------------------------------------
ALTER TABLE person ADD COLUMN two_machines_long boolean;
ALTER TABLE person ADD CONSTRAINT person_two_machines_long_needs_two
  CHECK (two_machines_long IS NOT TRUE OR two_machines IS TRUE);

-- Erased stays erased: the new column is cleared with the roster columns of 0017, in the same row write. The name sorts
-- before 0017's `person_erased_scrubs_work`, so the CHECK above sees both columns cleared.
CREATE FUNCTION person_erased_scrub_roster() RETURNS trigger
LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  NEW.two_machines_long := NULL;
  RETURN NEW;
END $$;
CREATE TRIGGER person_erased_scrubs_roster BEFORE UPDATE OF erasure_hash ON person
  FOR EACH ROW WHEN (OLD.erasure_hash IS NULL AND NEW.erasure_hash IS NOT NULL)
  EXECUTE FUNCTION person_erased_scrub_roster();

-- ---------------------------------------------------------------------------------------------------------------------
-- 3. No double booking. `placement_once` (0017) stops the same triple twice (and still names itself when that
-- happens: the same position is left to it); this stops a second position in the same shift. Allowed: exactly two positions, for a person with `two_machines`, both positions in one cell, and either
-- every hour figure is the standard 8 (NULL) or the person has `two_machines_long`. The rule is `mayShare` in
-- packages/domain/src/roster/types.ts, word for word. Two writes for one person and shift queue on an advisory lock,
-- so the second one sees the first. It guards writes to `placement`: a later change of the person's answer or of a
-- position's cell is reported by the planner's `double_booked` check instead.
-- ---------------------------------------------------------------------------------------------------------------------
CREATE FUNCTION placement_no_double_booking() RETURNS trigger
LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE
  others integer;
  other_cell text;
  longest integer;
  my_cell text;
  agreed boolean;
  agreed_long boolean;
BEGIN
  PERFORM pg_advisory_xact_lock(
    hashtextextended(NEW.tenant_id::text || '|' || NEW.person_id::text || '|' || NEW.shift_code, 35));
  SELECT count(*), min(pos.cell), max(coalesce(pl.hours, 8))
    INTO others, other_cell, longest
  FROM placement pl
  JOIN position pos ON pos.tenant_id = pl.tenant_id AND pos.id = pl.position_id
  WHERE pl.tenant_id = NEW.tenant_id AND pl.person_id = NEW.person_id AND pl.shift_code = NEW.shift_code
    AND pl.id <> NEW.id AND pl.position_id <> NEW.position_id;
  IF others = 0 THEN RETURN NEW; END IF;
  SELECT cell INTO my_cell FROM position WHERE tenant_id = NEW.tenant_id AND id = NEW.position_id;
  SELECT coalesce(two_machines, false), coalesce(two_machines_long, false) INTO agreed, agreed_long
  FROM person WHERE tenant_id = NEW.tenant_id AND id = NEW.person_id;
  IF others > 1 OR NOT coalesce(agreed, false) OR my_cell IS DISTINCT FROM other_cell
     OR (NOT coalesce(agreed_long, false) AND greatest(longest, coalesce(NEW.hours, 8)) > 8) THEN
    RAISE EXCEPTION 'placement: this person already stands on another position in shift %', NEW.shift_code
      USING ERRCODE = '23P01', CONSTRAINT = 'placement_no_double_booking';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER placement_no_double_booking
  BEFORE INSERT OR UPDATE OF position_id, shift_code, person_id, hours ON placement
  FOR EACH ROW EXECUTE FUNCTION placement_no_double_booking();

-- ---------------------------------------------------------------------------------------------------------------------
-- 4. A plan locked ahead. A snapshot may carry the days it is the plan for; an approved one with such a period can be
-- locked. While it is locked its placements, period and name cannot change and the row cannot be removed (unlock it
-- first: that is a visible act with a name on it), and no other locked plan of the plant may cover one of its days.
-- ---------------------------------------------------------------------------------------------------------------------
ALTER TABLE plan_snapshot ADD COLUMN valid_from date;
ALTER TABLE plan_snapshot ADD COLUMN valid_to date;
ALTER TABLE plan_snapshot ADD COLUMN locked_at timestamptz;
ALTER TABLE plan_snapshot ADD COLUMN locked_by_person_id uuid;
ALTER TABLE plan_snapshot ADD CONSTRAINT plan_snapshot_period
  CHECK ((valid_from IS NULL) = (valid_to IS NULL) AND (valid_from IS NULL OR valid_from <= valid_to));
ALTER TABLE plan_snapshot ADD CONSTRAINT plan_snapshot_lock_pair
  CHECK ((locked_at IS NULL) = (locked_by_person_id IS NULL));
ALTER TABLE plan_snapshot ADD CONSTRAINT plan_snapshot_lock_needs
  CHECK (locked_at IS NULL OR (valid_from IS NOT NULL AND approved_at IS NOT NULL));
ALTER TABLE plan_snapshot ADD CONSTRAINT plan_snapshot_locker_tenant_fk
  FOREIGN KEY (tenant_id, locked_by_person_id) REFERENCES person (tenant_id, id);
CREATE INDEX plan_snapshot_locked_idx ON plan_snapshot (tenant_id, valid_from, valid_to)
  WHERE locked_at IS NOT NULL;

CREATE FUNCTION plan_snapshot_lock_guard() RETURNS trigger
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
CREATE TRIGGER plan_snapshot_lock_guard BEFORE INSERT OR UPDATE OR DELETE ON plan_snapshot
  FOR EACH ROW EXECUTE FUNCTION plan_snapshot_lock_guard();

COMMIT;
