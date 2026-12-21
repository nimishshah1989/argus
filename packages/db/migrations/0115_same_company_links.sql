-- Migration 0115: the last two links between company tables that did not name the company (scorecard step 22, ADR 0247).
-- The readiness check counted 37 one-column links between company tables. 35 of them already have a twin that names
-- the company (`ticket_machine_tenant_fk` beside `ticket_machine_id_fkey`, and so on): the one-column key keeps its
-- ON DELETE rule, the twin keeps the row inside its company. Two had no twin, so the schema itself would have
-- accepted a row pointing at another company's person: `asset_register.owner_person_id` and
-- `intervention.decided_by_person_id` (both from 0015). They get one here, the same way as the other 35.
-- approved-by: ADR 0247 and the PR review on this file (thread "Close security and code quality findings", 21 Dec).
--   Additive: two foreign keys; no row is read, rewritten or removed. The file stops, changing nothing, if a row
--   already points at another company (it names the link and the count), so a bad row is found instead of hidden.
-- backup: deploy.sh takes an RDS snapshot before any pending migration; for a manual run take one first
--   (aws rds create-db-snapshot, or pg_dump -Fc). Revert: packages/db/migrations/down/0115_same_company_links.down.sql.
BEGIN;
SET LOCAL lock_timeout = '5s';

-- As in 0009: the migrating login owns the tables but cannot bypass row security on RDS. With row security off a
-- query a policy would filter raises an error instead of returning fewer rows, and FORCE is lifted for this
-- transaction on the tables read or validated here (the owner is then exempt); the end of the file puts it back.
SET LOCAL row_security = off;
ALTER TABLE asset_register NO FORCE ROW LEVEL SECURITY;
ALTER TABLE intervention NO FORCE ROW LEVEL SECURITY;
ALTER TABLE person NO FORCE ROW LEVEL SECURITY;

DO $$
DECLARE
  owners bigint;
  deciders bigint;
BEGIN
  SELECT count(*) INTO owners FROM asset_register a JOIN person p ON p.id = a.owner_person_id
   WHERE p.tenant_id <> a.tenant_id;
  SELECT count(*) INTO deciders FROM intervention i JOIN person p ON p.id = i.decided_by_person_id
   WHERE p.tenant_id <> i.tenant_id;
  IF owners > 0 OR deciders > 0 THEN
    RAISE EXCEPTION '0115 stopped, nothing changed: rows point at another company''s person: '
      'asset_register.owner_person_id % row(s), intervention.decided_by_person_id % row(s)', owners, deciders;
  END IF;
END $$;

ALTER TABLE asset_register ADD CONSTRAINT asset_register_owner_tenant_fk
  FOREIGN KEY (tenant_id, owner_person_id) REFERENCES person (tenant_id, id);
ALTER TABLE intervention ADD CONSTRAINT intervention_decider_tenant_fk
  FOREIGN KEY (tenant_id, decided_by_person_id) REFERENCES person (tenant_id, id);

ALTER TABLE asset_register FORCE ROW LEVEL SECURITY;
ALTER TABLE intervention FORCE ROW LEVEL SECURITY;
ALTER TABLE person FORCE ROW LEVEL SECURITY;

COMMIT;
