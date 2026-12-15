-- 0042: the technician's own words on the breakdown report (ADR 0105 item 10).
-- The floor keeps a worker's approved words in `ticket.problem_lang` (0001) beside the English `problem`. The breakdown
-- report gets the same for its two long boxes, so what a technician said in Gujarati or Hindi stays on the report and
-- the English never overwrites it. Both are NULL when the box was typed, or spoken in English.
-- Erased stays erased: own-language text can name a person too. Until now nothing scrubbed `ticket.problem_lang`, and
-- the heard and approved texts of a voice note (`ai_suggestion`, feature 'transcription') were out of reach of the
-- router role. A trigger in the manner of 0014 and 0017 replaces the leaver's name in all of them.
-- Apply with scripts/migrate.ts, not raw psql: only the runner lends app_router CREATE on schema public for OWNER TO.
-- approved-by: ADR 0105 item 10 and the PR review on this file (PR 944, thread "Add voice entry in Gujarati", 14 Dec).
--   The UPDATE statements below are the body of the erasure trigger: they run when a person is erased, never when
--   this file is applied. The REVOKE takes every right on the new function from PUBLIC, as 0014 and 0017 do.
-- backup: none needed for the up: it adds two empty columns, one grant, one function and one trigger, and reads or
--   changes no row. No table is added (D17). Revert: packages/db/migrations/down/0042_spoken_words.down.sql (it drops
--   the two columns with the words in them, so snapshot first).
BEGIN;
ALTER TABLE breakdown_report
  ADD COLUMN problem_lang text CHECK (problem_lang IS NULL OR length(problem_lang) <= 2000),
  ADD COLUMN corrective_action_lang text
    CHECK (corrective_action_lang IS NULL OR length(corrective_action_lang) <= 4000);

-- The router role could read ai_suggestion (0009). It may now rewrite the text of a suggestion, and nothing else.
GRANT UPDATE (output, updated_at) ON ai_suggestion TO app_router;

CREATE FUNCTION person_erased_scrub_spoken() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE pat text;
BEGIN
  -- Only an operator in the router role erases a person (D24); a stray write of the hash by the app role scrubs nothing.
  IF NOT pg_has_role(session_user, 'app_router', 'member') THEN RETURN NEW; END IF;
  -- The whole-word rule of `erase_person`, as in 0014 and 0017.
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
  IF pat IS NULL THEN RETURN NEW; END IF;
  -- 'Former staff' can be longer than the name it replaces; each result is cut to its column's own limit.
  UPDATE ticket SET problem_lang = left(regexp_replace(problem_lang, pat, 'Former staff', 'gi'), 2000),
    updated_at = now()
  WHERE tenant_id = OLD.tenant_id AND problem_lang ~* pat;
  UPDATE breakdown_report SET
    problem_lang = left(regexp_replace(problem_lang, pat, 'Former staff', 'gi'), 2000),
    corrective_action_lang = left(regexp_replace(corrective_action_lang, pat, 'Former staff', 'gi'), 4000),
    updated_at = now()
  WHERE tenant_id = OLD.tenant_id AND concat_ws(' ', problem_lang, corrective_action_lang) ~* pat;
  -- Only the three texts of a voice note are rewritten; a key that is absent or null stays so.
  UPDATE ai_suggestion SET
    output = output || jsonb_strip_nulls(jsonb_build_object(
      'heard', left(regexp_replace(output ->> 'heard', pat, 'Former staff', 'gi'), 2000),
      'approved', left(regexp_replace(output ->> 'approved', pat, 'Former staff', 'gi'), 2000),
      'english', left(regexp_replace(output ->> 'english', pat, 'Former staff', 'gi'), 2000))),
    updated_at = now()
  WHERE tenant_id = OLD.tenant_id AND feature = 'transcription'
    AND concat_ws(' ', output ->> 'heard', output ->> 'approved', output ->> 'english') ~* pat;
  RETURN NEW;
END $$;
ALTER FUNCTION person_erased_scrub_spoken() OWNER TO app_router;
REVOKE ALL ON FUNCTION person_erased_scrub_spoken() FROM PUBLIC;
CREATE TRIGGER person_erased_scrubs_spoken BEFORE UPDATE OF erasure_hash ON person
  FOR EACH ROW WHEN (OLD.erasure_hash IS NULL AND NEW.erasure_hash IS NOT NULL)
  EXECUTE FUNCTION person_erased_scrub_spoken();
COMMIT;
