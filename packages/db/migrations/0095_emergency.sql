-- Migration 0095: the emergency button (ADR 0185).
-- A person holds the red button for three seconds; one `emergency` row is written and the plant's chain of command is
-- told at once. Each row is the whole record of one emergency: who pressed, where, what kind (set after the alert, so
-- the alert never waits on a menu), every round of alerts and who was in it, who answered "I'm going" and when, and how
-- it was closed. The timeline is a JSON list of ids and times only, never a name. Who is in the chain is a `setting`
-- row (`emergency.chain`), so it needs no table.
-- Dated in packages/db/test/isolation.test.ts: an emergency is not a ticket (no machine stop, no SLA, no crew, and it
-- must be readable by every login, the wall board included), so it fits no existing table (ADR 0185 says why).
-- approved-by: ADR 0185 and the PR review on this file (thread "Build the emergency red button", 16 Dec 2026).
--   Additive: one table and one trigger on `person`; no existing row is read, rewritten or removed.
-- backup: none needed, no existing row changes. Revert: packages/db/migrations/down/0095_emergency.down.sql.
BEGIN;

CREATE TABLE emergency (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  kind text NOT NULL DEFAULT 'unknown' CHECK (kind IN ('unknown', 'fire', 'medical', 'gas', 'other')),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
  raised_at timestamptz NOT NULL DEFAULT now(),
  raised_by_login_id uuid,
  raised_by_person_id uuid,
  machine_id uuid,
  cell text CHECK (cell IS NULL OR length(btrim(cell)) BETWEEN 1 AND 80),
  -- The phone's own key for this press, so a retried request never raises a second emergency.
  client_key text NOT NULL CHECK (client_key ~ '^[A-Za-z0-9_-]{8,64}$'),
  -- How many alert rounds have gone out (1 after the first), and every person told so far.
  round smallint NOT NULL DEFAULT 0 CHECK (round BETWEEN 0 AND 100),
  alerted uuid[] NOT NULL DEFAULT '{}',
  -- [{"at": ISO time, "type": "raised" | "alerted" | "kind" | "responded" | "pressed_again" | "closed", ...ids}]
  timeline jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(timeline) = 'array'),
  first_response_at timestamptz,
  first_responder_id uuid,
  closed_at timestamptz,
  closed_by_person_id uuid,
  closed_by_login_id uuid,
  outcome text CHECK (outcome IS NULL OR outcome IN ('all_clear', 'handled', 'false_alarm', 'mistake')),
  injured boolean,
  close_note text CHECK (close_note IS NULL OR length(btrim(close_note)) BETWEEN 1 AND 500),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT emergency_closed CHECK ((status = 'closed') = (closed_at IS NOT NULL AND outcome IS NOT NULL)),
  CONSTRAINT emergency_tenant_id_unique UNIQUE (tenant_id, id),
  CONSTRAINT emergency_client_key_unique UNIQUE (tenant_id, client_key),
  CONSTRAINT emergency_machine_tenant_fk FOREIGN KEY (tenant_id, machine_id) REFERENCES machine (tenant_id, id),
  CONSTRAINT emergency_raised_person_tenant_fk FOREIGN KEY (tenant_id, raised_by_person_id)
    REFERENCES person (tenant_id, id),
  CONSTRAINT emergency_responder_tenant_fk FOREIGN KEY (tenant_id, first_responder_id)
    REFERENCES person (tenant_id, id),
  CONSTRAINT emergency_closed_person_tenant_fk FOREIGN KEY (tenant_id, closed_by_person_id)
    REFERENCES person (tenant_id, id),
  CONSTRAINT emergency_raised_login_tenant_fk FOREIGN KEY (tenant_id, raised_by_login_id)
    REFERENCES login (tenant_id, id) ON DELETE SET NULL (raised_by_login_id),
  CONSTRAINT emergency_closed_login_tenant_fk FOREIGN KEY (tenant_id, closed_by_login_id)
    REFERENCES login (tenant_id, id) ON DELETE SET NULL (closed_by_login_id)
);
CREATE INDEX emergency_open_idx ON emergency (tenant_id, raised_at DESC) WHERE status = 'open';
CREATE INDEX emergency_raised_idx ON emergency (tenant_id, raised_at DESC);

ALTER TABLE emergency ENABLE ROW LEVEL SECURITY;
ALTER TABLE emergency FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON emergency
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
GRANT SELECT, INSERT, UPDATE ON emergency TO app_user;
GRANT SELECT ON emergency TO app_backup;
CREATE POLICY backup_read ON emergency FOR SELECT TO app_backup USING (true);

-- Erased stays erased: an erased person's name, short name, number and own usernames are replaced in every close note
-- of the plant, with the whole-word rule of 0017's `person_erased_scrub_work`. Runs as the router role, as that does.
GRANT SELECT (tenant_id, close_note), UPDATE (close_note, updated_at) ON emergency TO app_router;
CREATE POLICY router_definer ON emergency TO app_router USING (true) WITH CHECK (true);
CREATE FUNCTION person_erased_scrub_emergency() RETURNS trigger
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
    UPDATE emergency
      SET close_note = left(regexp_replace(close_note, pat, 'Former staff', 'gi'), 500), updated_at = now()
    WHERE tenant_id = OLD.tenant_id AND close_note ~* pat;
  END IF;
  RETURN NEW;
END $$;
ALTER FUNCTION person_erased_scrub_emergency() OWNER TO app_router;
REVOKE ALL ON FUNCTION person_erased_scrub_emergency() FROM PUBLIC;
CREATE TRIGGER person_erased_scrubs_emergency BEFORE UPDATE OF erasure_hash ON person
  FOR EACH ROW WHEN (OLD.erasure_hash IS NULL AND NEW.erasure_hash IS NOT NULL)
  EXECUTE FUNCTION person_erased_scrub_emergency();

COMMIT;
