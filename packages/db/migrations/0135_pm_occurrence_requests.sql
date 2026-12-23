-- Migration 0135: production's requests on a planned PM (ADR 0316, Bhaven's note PM11).
-- `pm_occurrence.requests` is a JSON list, one entry per request production writes on a coming PM from the Floor: its
-- id, the words, who wrote it and when, and maintenance's answer with who gave it and when. People are ids, never names.
-- Written by POST /api/v1/pm/occurrences/:id/requests and PUT .../requests/:requestId, read with the PM's date and on
-- its report.
-- A column, not a table (table budget, D17): at most 20 short entries per date, never queried across dates. RLS is the
-- table's own.
-- Erased stays erased: a request or an answer can name a person, so the erasure trigger below cleans both, with the
-- whole-word rule of `erase_person` and of 0014, 0017 and 0095. ADR 0082 kept free text out of this table because
-- nothing reached it there; this trigger is what reaches it.
-- approved-by: ADR 0316 and the PR review on this file (thread "Build PM analysis and floor requests", 23 Dec 2026).
--   Additive: one column with a constant default and one trigger on `person`; no existing row is read, rewritten or
--   removed. The UPDATE is the body of the erasure trigger: it runs when a person is erased, never when this file runs.
-- backup: none needed, no existing row changes. Revert: packages/db/migrations/down/0135_pm_occurrence_requests.down.sql.
BEGIN;

ALTER TABLE pm_occurrence ADD COLUMN requests jsonb NOT NULL DEFAULT '[]'
  CONSTRAINT pm_occurrence_requests_list CHECK (jsonb_typeof(requests) = 'array' AND jsonb_array_length(requests) <= 20);

GRANT SELECT (tenant_id, requests), UPDATE (requests, updated_at) ON pm_occurrence TO app_router;
CREATE POLICY router_definer ON pm_occurrence TO app_router USING (true) WITH CHECK (true);

CREATE FUNCTION person_erased_scrub_pm_requests() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE pat text;
BEGIN
  -- Only an operator in the router role erases a person (D24); a stray write of the hash by the app role scrubs nothing.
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
    UPDATE pm_occurrence o
      SET requests = (
            SELECT jsonb_agg(r || jsonb_build_object(
                'text', regexp_replace(r->>'text', pat, 'Former staff', 'gi'),
                'answer', regexp_replace(r->>'answer', pat, 'Former staff', 'gi')) ORDER BY n)
            FROM jsonb_array_elements(o.requests) WITH ORDINALITY AS e(r, n)),
          updated_at = now()
    WHERE o.tenant_id = OLD.tenant_id
      AND EXISTS (SELECT 1 FROM jsonb_array_elements(o.requests) r
                  WHERE r->>'text' ~* pat OR r->>'answer' ~* pat);
  END IF;
  RETURN NEW;
END $$;
ALTER FUNCTION person_erased_scrub_pm_requests() OWNER TO app_router;
REVOKE ALL ON FUNCTION person_erased_scrub_pm_requests() FROM PUBLIC;
CREATE TRIGGER person_erased_scrubs_pm_requests BEFORE UPDATE OF erasure_hash ON person
  FOR EACH ROW WHEN (OLD.erasure_hash IS NULL AND NEW.erasure_hash IS NOT NULL)
  EXECUTE FUNCTION person_erased_scrub_pm_requests();

COMMIT;
