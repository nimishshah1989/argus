-- Readiness data checks (ADR 0240). Run as the database owner; prints one JSON object:
--   problems: company tables without forced row security + rows that point at another company's row
--   latent:   single-column links between company tables with no two-column (tenant_id, id) twin key beside them,
--             so the schema does not stop a cross-company link (a twin key does; the single key stays for ON DELETE)
-- Read-only: SELECTs only.
\set QUIET on
\pset format unaligned
\pset tuples_only on
CREATE TEMP TABLE readiness_fk AS
SELECT cl.relname AS child, rcl.relname AS parent, att.attname AS col, ratt.attname AS pcol,
  EXISTS (
    SELECT 1 FROM pg_constraint t
    WHERE t.contype = 'f' AND t.conrelid = con.conrelid AND t.confrelid = con.confrelid
      AND array_length(t.conkey, 1) = 2 AND t.conkey @> ARRAY[att.attnum,
        (SELECT attnum FROM pg_attribute WHERE attrelid = cl.oid AND attname = 'tenant_id')]::int2[]
  ) AS guarded
FROM pg_constraint con
JOIN pg_class cl ON cl.oid = con.conrelid
JOIN pg_class rcl ON rcl.oid = con.confrelid
JOIN pg_namespace n ON n.oid = cl.relnamespace AND n.nspname = 'public'
JOIN pg_attribute att ON att.attrelid = con.conrelid AND att.attnum = con.conkey[1]
JOIN pg_attribute ratt ON ratt.attrelid = con.confrelid AND ratt.attnum = con.confkey[1]
WHERE con.contype = 'f' AND array_length(con.conkey, 1) = 1
  AND EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = cl.oid AND attname = 'tenant_id')
  AND EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = rcl.oid AND attname = 'tenant_id');
DO $$
DECLARE r record; n bigint; cross_rows bigint := 0;
BEGIN
  FOR r IN SELECT * FROM readiness_fk LOOP
    EXECUTE format('SELECT count(*) FROM %I a JOIN %I b ON a.%I = b.%I WHERE a.tenant_id <> b.tenant_id',
                   r.child, r.parent, r.col, r.pcol) INTO n;
    cross_rows := cross_rows + n;
  END LOOP;
  PERFORM set_config('readiness.cross_rows', cross_rows::text, false);
END $$;
SELECT json_build_object(
  'rlsMissing', (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
                  WHERE n.nspname = 'public' AND c.relkind = 'r'
                    AND EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = c.oid AND attname = 'tenant_id')
                    AND NOT (c.relrowsecurity AND c.relforcerowsecurity)),
  'crossCompanyRows', current_setting('readiness.cross_rows')::bigint,
  'latent', (SELECT count(*) FROM readiness_fk WHERE NOT guarded)
);
