-- Migration 0171: leave requests (ADR 0431).
-- A person asks for days off; the company's approval steps (setting `approval_steps`, ADR 0430) sign it in order;
-- approved leave tells the manpower plan, PM dates and job pickers that the person is away. One new table: a request
-- has dates, a state and a trail of sign-offs that other requests point at by date, which a JSON setting cannot hold
-- or index. The leave types and their yearly allowances are a setting (`leave_types`), not a table.
-- The trail (`signoffs`) holds login ids, steps, decisions, times and notes, never a name: names are read at reply time,
-- so an erasure has nothing to rewrite there. The person's own reason is cleared when the person is erased.
-- approved-by: ADR 0431 and the PR review on this file (Nimish asked for leave requests with approvals set in
--   Settings, thread "Add leave requests with approvals", 1 Jan 2027 08:13 UTC).
--   Additive: one new table and one trigger on person; no existing row changes.
-- backup: none needed, no existing row changes. Revert: packages/db/migrations/down/0171_leave_request.down.sql.
BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE TABLE leave_request (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  person_id uuid NOT NULL,
  -- A `code` of the company's `leave_types` setting at the time of asking; a type removed later keeps its requests.
  type_code text NOT NULL CHECK (type_code ~ '^[a-z][a-z0-9_]{0,23}$'),
  from_day date NOT NULL,
  to_day date NOT NULL,
  half_day boolean NOT NULL DEFAULT false,
  -- Calendar days, or 0.5: fixed when asked, so a later change of rules does not move a signed balance.
  days numeric(5, 1) NOT NULL CHECK (days > 0 AND days <= 120 AND days * 2 = trunc(days * 2)),
  reason text CHECK (reason IS NULL OR char_length(reason) <= 500),
  status text NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'approved', 'refused', 'cancelled')),
  -- [{ step, decision, by_login, at, note }] in the order signed (ADR 0430).
  signoffs jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(signoffs) = 'array'),
  -- The login that asked: the person's own, or a supervisor's for a worker without one.
  filed_by_login_id uuid,
  -- True when that login is not the person's own: the trail says who asked for them.
  filed_for_other boolean NOT NULL DEFAULT false,
  cancelled_by_login_id uuid,
  cancelled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT leave_request_tenant_id_unique UNIQUE (tenant_id, id),
  CONSTRAINT leave_request_days_order CHECK (to_day >= from_day),
  CONSTRAINT leave_request_half_one_day CHECK (NOT half_day OR from_day = to_day),
  CONSTRAINT leave_request_person_tenant_fk FOREIGN KEY (tenant_id, person_id) REFERENCES person (tenant_id, id),
  CONSTRAINT leave_request_filer_tenant_fk FOREIGN KEY (tenant_id, filed_by_login_id)
    REFERENCES login (tenant_id, id) ON DELETE SET NULL (filed_by_login_id),
  CONSTRAINT leave_request_canceller_tenant_fk FOREIGN KEY (tenant_id, cancelled_by_login_id)
    REFERENCES login (tenant_id, id) ON DELETE SET NULL (cancelled_by_login_id)
);
CREATE INDEX leave_request_person_idx ON leave_request (tenant_id, person_id, from_day);
-- Who is away between two days: the planner and PM pickers ask this for live requests only.
CREATE INDEX leave_request_live_days_idx ON leave_request (tenant_id, from_day, to_day)
  WHERE status IN ('waiting', 'approved');

ALTER TABLE leave_request ENABLE ROW LEVEL SECURITY;
ALTER TABLE leave_request FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON leave_request
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
-- Never deleted by the app: a request is cancelled, refused or approved, and its trail stays.
GRANT SELECT, INSERT, UPDATE ON leave_request TO app_user;
GRANT SELECT ON leave_request TO app_backup;
CREATE POLICY backup_read ON leave_request FOR SELECT TO app_backup USING (true);

-- An erased person's reasons go: they are the person's own words about their life. The signers' notes on the person's
-- requests go too, as they may name the person. Only the router role runs this, as 0150 does for floor log notes.
GRANT SELECT (tenant_id, person_id, reason, signoffs), UPDATE (reason, signoffs) ON leave_request TO app_router;
CREATE POLICY router_definer ON leave_request TO app_router USING (true) WITH CHECK (true);
CREATE FUNCTION person_erased_scrub_leave() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NOT pg_has_role(session_user, 'app_router', 'member') THEN RETURN NEW; END IF;
  UPDATE leave_request
     SET reason = NULL,
         signoffs = COALESCE(
           (SELECT jsonb_agg(s || '{"note": null}'::jsonb) FROM jsonb_array_elements(signoffs) AS s), '[]'::jsonb)
   WHERE tenant_id = OLD.tenant_id AND person_id = OLD.id;
  RETURN NEW;
END $$;
ALTER FUNCTION person_erased_scrub_leave() OWNER TO app_router;
REVOKE ALL ON FUNCTION person_erased_scrub_leave() FROM PUBLIC;
CREATE TRIGGER person_erased_scrubs_leave BEFORE UPDATE OF erasure_hash ON person
  FOR EACH ROW WHEN (OLD.erasure_hash IS NULL AND NEW.erasure_hash IS NOT NULL)
  EXECUTE FUNCTION person_erased_scrub_leave();

COMMIT;
