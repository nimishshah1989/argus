-- Migration 0150: Floor Mode phones and their log (ADR 0340).
-- Floor Mode is the Android app that, during a shift, opens only calls, SMS and Uptimo on a worker's own phone. This
-- file gives Uptimo its side: which phone belongs to which person, the log the phone sends, and the key the gate codes
-- are made with.
--   floor_phone: one row per phone a person linked, and per code screen (a gate TV that shows the entry, break and exit
--     codes). A row starts `pending` with a one-time pairing code, becomes `linked` when the phone scans it, and ends
--     `unlinked`. Only hashes of the pairing code and of the device token are kept.
--   floor_log: what happened, append-only. The phone's own events (shift started, break, phone area, protection off,
--     heartbeats), the server's (phone linked, alert sent) and HR's notes. Nothing is ever changed or removed: app_user
--     may only read and add. A correction is a note beside a line. App names and locations are never stored.
--   floor_key: the plant's secret for the entry, break and exit codes and the phone-area beacon, by version. It is not a
--     `setting` row because every login reads the settings list; only linked phones and the server see this.
-- Dated in packages/db/test/isolation.test.ts: no existing table holds a device that is not a login's session, an
-- append-only phone log, or a secret no login may read (ADR 0340 says why each fits nowhere else).
-- approved-by: ADR 0340 and the PR review on this file (thread "Build Floor Mode HR system", Nimish 29 Dec 2026:
--   "so lets build that connection to uptimo servers and the complete hr system around it").
--   Additive: three tables and one trigger on `person`; no existing row is read, rewritten or removed.
-- backup: none needed, no existing row changes. Revert: packages/db/migrations/down/0150_floor_phones.down.sql.
BEGIN;

CREATE TABLE floor_phone (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('phone', 'screen')),
  -- A phone is one person's; a code screen is nobody's and has a name ("Main gate").
  person_id uuid,
  label text CHECK (label IS NULL OR length(btrim(label)) BETWEEN 1 AND 80),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'linked', 'unlinked')),
  -- SHA-256 (hex) of the one-time pairing code, and when it stops working.
  pair_code_hash text CHECK (pair_code_hash IS NULL OR pair_code_hash ~ '^[0-9a-f]{64}$'),
  pair_expires_at timestamptz,
  -- SHA-256 (hex) of the device token the phone or screen sends on every call.
  token_hash text CHECK (token_hash IS NULL OR token_hash ~ '^[0-9a-f]{64}$'),
  -- What the phone said about itself when it linked; refreshed on every heartbeat.
  install_id uuid,
  model text CHECK (model IS NULL OR length(model) <= 80),
  android text CHECK (android IS NULL OR length(android) <= 20),
  app_version text CHECK (app_version IS NULL OR length(app_version) <= 20),
  screens smallint CHECK (screens IS NULL OR screens BETWEEN 1 AND 4),
  made_by_person_id uuid,
  linked_at timestamptz,
  unlinked_at timestamptz,
  unlinked_by_person_id uuid,
  unlink_reason text CHECK (unlink_reason IS NULL OR unlink_reason IN ('hr', 'replaced', 'person_left')),
  -- The newest report from the phone: when it arrived, and the battery, network and mode it gave.
  last_seen_at timestamptz,
  last_battery smallint CHECK (last_battery IS NULL OR last_battery BETWEEN 0 AND 100),
  last_charging boolean,
  last_network text CHECK (last_network IS NULL OR last_network IN ('wifi', 'mobile', 'none')),
  last_mode text CHECK (last_mode IS NULL OR last_mode IN ('blocking', 'break', 'phone_area', 'off_shift')),
  -- Phone clock minus server clock, in seconds, when more than five minutes apart; null when it keeps time.
  clock_offset_s integer,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT floor_phone_owner CHECK ((kind = 'phone') = (person_id IS NOT NULL) AND (kind = 'screen') = (label IS NOT NULL)),
  CONSTRAINT floor_phone_pending CHECK (status <> 'pending' OR (pair_code_hash IS NOT NULL AND pair_expires_at IS NOT NULL)),
  CONSTRAINT floor_phone_linked CHECK (status <> 'linked' OR (token_hash IS NOT NULL AND linked_at IS NOT NULL)),
  CONSTRAINT floor_phone_unlinked CHECK ((status = 'unlinked') = (unlinked_at IS NOT NULL)),
  CONSTRAINT floor_phone_tenant_id_unique UNIQUE (tenant_id, id),
  CONSTRAINT floor_phone_person_tenant_fk FOREIGN KEY (tenant_id, person_id) REFERENCES person (tenant_id, id),
  CONSTRAINT floor_phone_maker_tenant_fk FOREIGN KEY (tenant_id, made_by_person_id) REFERENCES person (tenant_id, id),
  CONSTRAINT floor_phone_unlinker_tenant_fk FOREIGN KEY (tenant_id, unlinked_by_person_id)
    REFERENCES person (tenant_id, id)
);
-- A person has one linked phone at a time; linking another unlinks the first.
CREATE UNIQUE INDEX floor_phone_one_per_person ON floor_phone (tenant_id, person_id)
  WHERE status = 'linked' AND kind = 'phone';
CREATE UNIQUE INDEX floor_phone_token ON floor_phone (tenant_id, token_hash) WHERE token_hash IS NOT NULL;
CREATE UNIQUE INDEX floor_phone_pair_code ON floor_phone (tenant_id, pair_code_hash) WHERE status = 'pending';

ALTER TABLE floor_phone ENABLE ROW LEVEL SECURITY;
ALTER TABLE floor_phone FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON floor_phone
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
GRANT SELECT, INSERT, UPDATE ON floor_phone TO app_user;
GRANT SELECT ON floor_phone TO app_backup;
CREATE POLICY backup_read ON floor_phone FOR SELECT TO app_backup USING (true);

CREATE TABLE floor_log (
  -- A phone event keeps the id the phone made, so a batch sent twice is stored once.
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  -- Whose log the line is in.
  person_id uuid NOT NULL,
  phone_id uuid,
  source text NOT NULL CHECK (source IN ('phone', 'hr', 'server')),
  type text NOT NULL CHECK (type ~ '^[a-z_]{3,40}$'),
  -- When it happened: the phone's own clock for a phone event, the server's for the rest.
  at timestamptz NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  -- Arrived more than two minutes after it happened (the phone had no signal, or was off).
  delayed boolean NOT NULL DEFAULT false,
  -- Time since the phone started and an id per start: orders a phone's events even if its clock was moved.
  elapsed_ms bigint CHECK (elapsed_ms IS NULL OR elapsed_ms >= 0),
  boot_id uuid,
  data jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(data) = 'object' AND pg_column_size(data) <= 2000),
  -- A note: the line it is about, who wrote it, and the words.
  about_id uuid,
  author_person_id uuid,
  note text CHECK (note IS NULL OR length(btrim(note)) BETWEEN 1 AND 1000),
  PRIMARY KEY (tenant_id, id),
  CONSTRAINT floor_log_note CHECK ((type = 'note') = (note IS NOT NULL) AND (type = 'note') = (source = 'hr')
    AND (source = 'hr') = (author_person_id IS NOT NULL)),
  CONSTRAINT floor_log_phone_fields CHECK (source = 'phone' OR (elapsed_ms IS NULL AND boot_id IS NULL AND NOT delayed)),
  CONSTRAINT floor_log_person_tenant_fk FOREIGN KEY (tenant_id, person_id) REFERENCES person (tenant_id, id),
  CONSTRAINT floor_log_phone_tenant_fk FOREIGN KEY (tenant_id, phone_id) REFERENCES floor_phone (tenant_id, id),
  CONSTRAINT floor_log_author_tenant_fk FOREIGN KEY (tenant_id, author_person_id) REFERENCES person (tenant_id, id),
  CONSTRAINT floor_log_about_fk FOREIGN KEY (tenant_id, about_id) REFERENCES floor_log (tenant_id, id)
);
CREATE INDEX floor_log_person_at_idx ON floor_log (tenant_id, person_id, at);
CREATE INDEX floor_log_at_idx ON floor_log (tenant_id, at);

ALTER TABLE floor_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE floor_log FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON floor_log
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
-- The log cannot be changed or cut: the app may read it and add to it, nothing else.
GRANT SELECT, INSERT ON floor_log TO app_user;
GRANT SELECT ON floor_log TO app_backup;
CREATE POLICY backup_read ON floor_log FOR SELECT TO app_backup USING (true);

-- Erased stays erased: an erased person's name, short name, number and own usernames are replaced in every note of the
-- plant, with the whole-word rule of 0017's `person_erased_scrub_work`. The one change ever made to a log line, and
-- only by the router role, as 0095 does for emergency close notes.
GRANT SELECT (tenant_id, note), UPDATE (note) ON floor_log TO app_router;
CREATE POLICY router_definer ON floor_log TO app_router USING (true) WITH CHECK (true);
CREATE FUNCTION person_erased_scrub_floor_log() RETURNS trigger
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
    UPDATE floor_log
      SET note = left(regexp_replace(note, pat, 'Former staff', 'gi'), 1000)
    WHERE tenant_id = OLD.tenant_id AND note ~* pat;
  END IF;
  RETURN NEW;
END $$;
ALTER FUNCTION person_erased_scrub_floor_log() OWNER TO app_router;
REVOKE ALL ON FUNCTION person_erased_scrub_floor_log() FROM PUBLIC;
CREATE TRIGGER person_erased_scrubs_floor_log BEFORE UPDATE OF erasure_hash ON person
  FOR EACH ROW WHEN (OLD.erasure_hash IS NULL AND NEW.erasure_hash IS NOT NULL)
  EXECUTE FUNCTION person_erased_scrub_floor_log();

CREATE TABLE floor_key (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  version integer NOT NULL CHECK (version > 0),
  -- 32 random bytes, base64url without padding. The phone uses these 43 characters as the HMAC key's bytes.
  secret text NOT NULL CHECK (secret ~ '^[A-Za-z0-9_-]{43}$'),
  made_by_person_id uuid,
  made_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT floor_key_version_unique UNIQUE (tenant_id, version),
  CONSTRAINT floor_key_tenant_id_unique UNIQUE (tenant_id, id),
  CONSTRAINT floor_key_maker_tenant_fk FOREIGN KEY (tenant_id, made_by_person_id) REFERENCES person (tenant_id, id)
);

ALTER TABLE floor_key ENABLE ROW LEVEL SECURITY;
ALTER TABLE floor_key FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON floor_key
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
-- Keys are added, never changed: a new key is a new version, and the one before keeps working for a day.
GRANT SELECT, INSERT ON floor_key TO app_user;
GRANT SELECT ON floor_key TO app_backup;
CREATE POLICY backup_read ON floor_key FOR SELECT TO app_backup USING (true);

COMMIT;
