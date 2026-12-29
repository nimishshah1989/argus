-- 0162: a company's controlled-form numbers are its own (thread "Set up Resource as a new company", 29 Dec 2026).
-- Until now the app printed Cosmos's numbers (CE-MTN-F-01, -02, -04 and, on the PM report, -10) as the default
-- "Document no." for every company. The build that ships with this migration has no default: a company prints only
-- the numbers it has typed (setting `audit.forms`). So Cosmos keeps exactly what it prints today, its numbers are
-- copied into its own setting here, only where it has not typed one already. Nothing else changes; no other company.
-- backup: the release takes a database snapshot before any pending migration (infra/instance/deploy.sh).
BEGIN;
SET LOCAL lock_timeout = '5s';

DO $$
DECLARE
  cosmos uuid;
  stored jsonb;
  defaults jsonb := '{"machines": "CE-MTN-F-01", "pm": "CE-MTN-F-02", "breakdowns": "CE-MTN-F-04", "pmReport": "CE-MTN-F-10"}';
  register text;
  form_no text;
BEGIN
  SELECT id INTO cosmos FROM tenant WHERE slug = 'cosmos';
  IF cosmos IS NULL THEN
    RETURN;
  END IF;
  -- Row security filters the owner too: name the company for this transaction.
  PERFORM set_config('app.tenant_id', cosmos::text, true);
  SELECT value INTO stored FROM setting WHERE tenant_id = cosmos AND key = 'audit.forms';
  stored := COALESCE(stored, '{}'::jsonb);
  FOR register, form_no IN SELECT * FROM jsonb_each_text(defaults) LOOP
    IF COALESCE(btrim(stored #>> ARRAY[register, 'formNo']), '') = '' THEN
      stored := jsonb_set(stored, ARRAY[register], COALESCE(stored -> register, '{}'::jsonb) || jsonb_build_object('formNo', form_no));
    END IF;
  END LOOP;
  INSERT INTO setting (tenant_id, key, value) VALUES (cosmos, 'audit.forms', stored)
  ON CONFLICT (tenant_id, key) DO UPDATE SET value = EXCLUDED.value, updated_at = now();
END $$;

COMMIT;
