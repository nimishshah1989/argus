-- Migration 0170: travel claims (ADR 0420). A person logs each trip on the Desk the day it happens; the month's trips
-- are one claim, sent and then signed in the company's approval steps, and printed as the plant's Local Conveyance
-- Report. Rates per km stay a `setting` row (`travel_rates`); each trip keeps the rate it was saved with.
-- Dated in packages/db/test/isolation.test.ts: hundreds of trips a month per plant, each pointing at its month's claim
-- (a foreign key, so a signed month's lines lock together), fit neither `setting` nor `list_item`.
-- approved-by: ADR 0420; Nimish's ask in thread "Add travel claim form to Desk", 1 Jan 2027 08:11 UTC.
--   Additive: two new tables, no existing row changes.
-- backup: none needed, no existing row changes. Revert: packages/db/migrations/down/0170_travel_claims.down.sql.
BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE TABLE travel_claim (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  person_id uuid NOT NULL,
  -- The first day of the claim's month.
  month date NOT NULL CHECK (extract(day FROM month) = 1),
  -- Set when the person sends the month; cleared when a refusal sends it back.
  sent_at timestamptz,
  -- Who sent it: the person, or the supervisor who logs for someone without a login of their own ("For:" box).
  sent_by_login_id uuid,
  -- The signatures of this round, in order: [{ step, decision, by_login, at, note }] (ADR 0430's shape).
  signoffs jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(signoffs) = 'array'),
  -- waiting and approved only once sent; refused goes back to the person.
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'waiting', 'approved', 'refused')),
  remark text CHECK (remark IS NULL OR char_length(remark) <= 300),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT travel_claim_tenant_id_unique UNIQUE (tenant_id, id),
  CONSTRAINT travel_claim_person_month_unique UNIQUE (tenant_id, person_id, month),
  CONSTRAINT travel_claim_person_tenant_fk FOREIGN KEY (tenant_id, person_id) REFERENCES person (tenant_id, id),
  CONSTRAINT travel_claim_sender_fk FOREIGN KEY (tenant_id, sent_by_login_id) REFERENCES login (tenant_id, id),
  CONSTRAINT travel_claim_sent_when_signed CHECK (status IN ('draft', 'refused') OR sent_at IS NOT NULL)
);
CREATE INDEX travel_claim_month_idx ON travel_claim (tenant_id, month, status);

ALTER TABLE travel_claim ENABLE ROW LEVEL SECURITY;
ALTER TABLE travel_claim FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON travel_claim
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
GRANT SELECT, INSERT, UPDATE ON travel_claim TO app_user;
GRANT SELECT ON travel_claim TO app_backup;
CREATE POLICY backup_read ON travel_claim FOR SELECT TO app_backup USING (true);

CREATE TABLE travel_trip (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  claim_id uuid NOT NULL,
  trip_date date NOT NULL,
  from_place text NOT NULL CHECK (char_length(btrim(from_place)) BETWEEN 1 AND 60),
  to_place text NOT NULL CHECK (char_length(btrim(to_place)) BETWEEN 1 AND 60),
  -- The paper form's "Mode": how many times the trip was made that day.
  times integer NOT NULL CHECK (times BETWEEN 1 AND 20),
  km_each numeric(5, 1) NOT NULL CHECK (km_each > 0 AND km_each <= 500),
  km numeric(6, 1) GENERATED ALWAYS AS (times * km_each) STORED,
  vehicle text NOT NULL CHECK (vehicle IN ('two_wheeler', 'four_wheeler')),
  -- The company's rate when the trip was saved, in paise per km.
  rate_paise integer NOT NULL CHECK (rate_paise BETWEEN 1 AND 100000),
  amount_paise integer GENERATED ALWAYS AS (round(times * km_each * rate_paise)::integer) STORED,
  note text CHECK (note IS NULL OR char_length(note) <= 200),
  made_by_login_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT travel_trip_claim_fk FOREIGN KEY (tenant_id, claim_id) REFERENCES travel_claim (tenant_id, id)
    ON DELETE CASCADE,
  CONSTRAINT travel_trip_maker_fk FOREIGN KEY (tenant_id, made_by_login_id) REFERENCES login (tenant_id, id)
);
CREATE INDEX travel_trip_claim_idx ON travel_trip (tenant_id, claim_id, trip_date);

ALTER TABLE travel_trip ENABLE ROW LEVEL SECURITY;
ALTER TABLE travel_trip FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON travel_trip
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
GRANT SELECT, INSERT, UPDATE, DELETE ON travel_trip TO app_user;
GRANT SELECT ON travel_trip TO app_backup;
CREATE POLICY backup_read ON travel_trip FOR SELECT TO app_backup USING (true);

COMMIT;
