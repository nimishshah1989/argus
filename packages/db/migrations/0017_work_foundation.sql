-- Migration 0017: the shared foundation for the 14 Dec build (ADR 0082). Eleven tables, eight columns on `person`, one
-- column on `file`, two wider CHECKs, and one erasure trigger, so that the spares, PM workflow, manpower planner,
-- conversation and dashboards threads each find their tables on `main` and none of them has to add one.
--   Spares:        `spare`, `spare_issue`
--   PM workflow:   `pm_occurrence`, `pm_assignment`
--   Planner:       `position`, `placement`, `plan_snapshot`, and the roster columns on `person`
--   Conversation:  `thread`, `message`, `thread_member`, and `file.message_id`
--   Dashboards:    `dashboard`
--   Glossary:      `glossary_term.direction` also takes Hindi
-- What is deliberately NOT a table (D17's rule, kept by ADR 0082): spare aliases (a column on `spare`), spare stock (three
-- columns on `spare`, fed through `import_batch`), a PM checklist per machine type (the category-level `pm_plan` that
-- already exists), PM results and readings (`breakdown_report.pm_report`, as today), the three production shifts (a
-- `setting`), a chat room (a `thread` of kind `room`), an attachment (`file.message_id`), a read marker (a column on
-- `thread_member`) and a board's cards (a list on the `dashboard` row).
-- Apply with scripts/migrate.ts, not raw psql: the runner lends app_router CREATE on schema public for the OWNER TO
-- below and owns the transaction (D24 point 4).
-- approved-by: ADR 0082 (the model and the amended table budget, Nimish's 14 Dec instruction to build the whole plan)
--   and the PR review on this file. The two drops below are the unnamed `file_kind_check` and
--   `glossary_term_direction_check`, each re-created in the same transaction with more values; no row is rewritten.
--   The EXECUTE is the RLS loop of 0012/0015 over a fixed list of table names. The REVOKE takes PUBLIC's default
--   EXECUTE off the new trigger function.
-- backup: full snapshot first (RDS: aws rds create-db-snapshot; elsewhere pg_dump -Fc), its id recorded in the deploy
--   note. The up is additive apart from the two constraint swaps. Revert:
--   packages/db/migrations/down/0017_work_foundation.down.sql (it drops the eleven tables with every row in them, so
--   take a snapshot before a revert too).

BEGIN;

-- A stuck deploy must fail, not queue behind a long transaction and block the app behind it.
SET LOCAL lock_timeout = '5s';

-- Re-creating a CHECK validates every existing row. On RDS the migration role owns the tables but is not a superuser,
-- so FORCE row security would hide rows from a read (D24 point 5): turn row security off so a hidden row is an error,
-- lift FORCE on the two tables for this transaction and put it back at the end.
SET LOCAL row_security = off;
ALTER TABLE file NO FORCE ROW LEVEL SECURITY;
ALTER TABLE glossary_term NO FORCE ROW LEVEL SECURITY;

-- ---------------------------------------------------------------------------------------------------------------------
-- 1. Spares. The plant's SAP holds the stock; nobody at the plant can reach its interface, so the bridge is two files:
-- a stock file uploaded into Argus and a consumption file downloaded for the stores person to post into SAP.
-- ---------------------------------------------------------------------------------------------------------------------

-- The spare master. `aliases` holds the other spellings people type or say (lower case, trimmed; the 14 Dec export has
-- 217 spellings on 225 rows), as `list_item.aliases` does for breakdown codes. The stock is the figure of the last
-- upload: `stock_qty` as of `stock_as_of`, from the import batch `stock_batch_id`. What is in stock now is that figure
-- minus the issues since then, which the spares module works out; it is never stored twice. NULL stock means "no stock
-- file has named this spare yet", which is different from 0. A figure keyed in by hand has no batch; a batch without a
-- figure means nothing, so it is refused. A trigger keeps `aliases` trimmed, lower case and free of repeats, the way
-- `list_item_check_aliases` does, so a search on a typed spelling cannot miss because of a capital or a space.
CREATE TABLE spare (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  code text NOT NULL CHECK (btrim(code) <> '' AND char_length(code) <= 60),
  name text NOT NULL CHECK (btrim(name) <> '' AND char_length(name) <= 200),
  name_gu text,
  name_hi text,
  unit text NOT NULL DEFAULT 'nos' CHECK (btrim(unit) <> '' AND char_length(unit) <= 20),
  sap_code text CHECK (sap_code IS NULL OR (btrim(sap_code) <> '' AND char_length(sap_code) <= 60)),
  critical boolean NOT NULL DEFAULT false,
  aliases text[] NOT NULL DEFAULT '{}',
  min_qty numeric(14, 3) CHECK (min_qty IS NULL OR min_qty >= 0),
  unit_cost numeric(12, 2) CHECK (unit_cost IS NULL OR unit_cost >= 0),
  stock_qty numeric(14, 3),
  stock_as_of timestamptz,
  stock_batch_id uuid,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT spare_tenant_code_unique UNIQUE (tenant_id, code),
  CONSTRAINT spare_tenant_id_unique UNIQUE (tenant_id, id),
  CONSTRAINT spare_stock_pair CHECK ((stock_qty IS NULL) = (stock_as_of IS NULL)),
  CONSTRAINT spare_stock_batch_needs_stock CHECK (stock_batch_id IS NULL OR stock_qty IS NOT NULL),
  CONSTRAINT spare_stock_batch_tenant_fk FOREIGN KEY (tenant_id, stock_batch_id)
    REFERENCES import_batch (tenant_id, id)
);
CREATE UNIQUE INDEX spare_tenant_sap_code_unique ON spare (tenant_id, sap_code) WHERE sap_code IS NOT NULL;
CREATE INDEX spare_aliases_idx ON spare USING gin (aliases);
CREATE FUNCTION spare_clean_aliases() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.aliases := ARRAY(SELECT DISTINCT lower(btrim(a)) FROM unnest(NEW.aliases) a WHERE btrim(a) <> '' ORDER BY 1);
  RETURN NEW;
END $$;
CREATE TRIGGER spare_aliases_clean BEFORE INSERT OR UPDATE OF aliases ON spare
  FOR EACH ROW EXECUTE FUNCTION spare_clean_aliases();

-- One spare used on one job. The job is always a ticket: a breakdown, or a PM job (a ticket raised on the `pm`
-- channel), so "ticket or PM" is one link. `unit_cost` is the price on the day, kept so a later price change does not
-- rewrite past spend. `exported_at` is set when the line goes out in a consumption file; `voided_at` withdraws a line
-- entered by mistake (rows are never deleted: the stores file may already carry them).
CREATE TABLE spare_issue (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  spare_id uuid NOT NULL,
  ticket_id uuid NOT NULL,
  qty numeric(14, 3) NOT NULL CHECK (qty > 0),
  unit_cost numeric(12, 2) CHECK (unit_cost IS NULL OR unit_cost >= 0),
  issued_by_person_id uuid,
  issued_at timestamptz NOT NULL DEFAULT now(),
  exported_at timestamptz,
  voided_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT spare_issue_spare_tenant_fk FOREIGN KEY (tenant_id, spare_id) REFERENCES spare (tenant_id, id),
  CONSTRAINT spare_issue_ticket_tenant_fk FOREIGN KEY (tenant_id, ticket_id) REFERENCES ticket (tenant_id, id),
  CONSTRAINT spare_issue_person_tenant_fk FOREIGN KEY (tenant_id, issued_by_person_id)
    REFERENCES person (tenant_id, id)
);
CREATE INDEX spare_issue_ticket_idx ON spare_issue (tenant_id, ticket_id);
CREATE INDEX spare_issue_spare_idx ON spare_issue (tenant_id, spare_id, issued_at);
CREATE INDEX spare_issue_unexported_idx ON spare_issue (tenant_id, issued_at)
  WHERE exported_at IS NULL AND voided_at IS NULL;

-- ---------------------------------------------------------------------------------------------------------------------
-- 2. PM workflow. The frequency per machine is already `pm_plan.machine_id` + `interval_days`, the checklist per
-- machine type is already the category-level `pm_plan` (a machine plan with an empty checklist takes its category's),
-- and the result with its readings is already `breakdown_report.pm_report`. What was missing is the planned date
-- itself and its road from the calendar to the shop floor.
-- ---------------------------------------------------------------------------------------------------------------------

-- One planned PM date of one machine. States: `proposed` (on the calendar), `notified` (production has been told,
-- 15 days ahead), `confirmed` (production accepted the date), `locked` (the machine is held for that day), then `done`
-- or `missed`; `cancelled` withdraws a date without losing the row. `source` says where the date came from, as the
-- platform's PM Plan sheet does. `ticket_id` is the PM job once it is raised; a ticket belongs to one occurrence.
-- Free text about an occurrence goes in its conversation thread, not in a note column.
CREATE TABLE pm_occurrence (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  pm_plan_id uuid NOT NULL,
  machine_id uuid NOT NULL,
  planned_on date NOT NULL,
  source text NOT NULL DEFAULT 'manual' CHECK (source IN ('plan', 'suggested', 'rule', 'manual', 'move')),
  state text NOT NULL DEFAULT 'proposed'
    CHECK (state IN ('proposed', 'notified', 'confirmed', 'locked', 'done', 'missed', 'cancelled')),
  notified_at timestamptz,
  confirmed_at timestamptz,
  confirmed_by_person_id uuid,
  locked_at timestamptz,
  done_on date,
  ticket_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT pm_occurrence_tenant_id_unique UNIQUE (tenant_id, id),
  CONSTRAINT pm_occurrence_plan_machine_day_unique UNIQUE (tenant_id, pm_plan_id, machine_id, planned_on),
  CONSTRAINT pm_occurrence_confirmed_shape CHECK (state NOT IN ('confirmed', 'locked') OR confirmed_at IS NOT NULL),
  CONSTRAINT pm_occurrence_locked_shape CHECK (state <> 'locked' OR locked_at IS NOT NULL),
  CONSTRAINT pm_occurrence_done_shape CHECK ((state = 'done') = (done_on IS NOT NULL)),
  CONSTRAINT pm_occurrence_plan_tenant_fk FOREIGN KEY (tenant_id, pm_plan_id) REFERENCES pm_plan (tenant_id, id),
  CONSTRAINT pm_occurrence_machine_tenant_fk FOREIGN KEY (tenant_id, machine_id) REFERENCES machine (tenant_id, id),
  CONSTRAINT pm_occurrence_confirmer_tenant_fk FOREIGN KEY (tenant_id, confirmed_by_person_id)
    REFERENCES person (tenant_id, id),
  CONSTRAINT pm_occurrence_ticket_tenant_fk FOREIGN KEY (tenant_id, ticket_id) REFERENCES ticket (tenant_id, id)
);
CREATE INDEX pm_occurrence_day_idx ON pm_occurrence (tenant_id, planned_on);
CREATE INDEX pm_occurrence_machine_idx ON pm_occurrence (tenant_id, machine_id, planned_on);
CREATE UNIQUE INDEX pm_occurrence_ticket_unique ON pm_occurrence (tenant_id, ticket_id) WHERE ticket_id IS NOT NULL;

-- Who is put on a planned PM before its ticket exists (so they show as blocked that day). Once the job is raised the
-- people working on it are `crew_member` rows, as on every ticket; this table is the plan, that one is what happened.
CREATE TABLE pm_assignment (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  pm_occurrence_id uuid NOT NULL,
  person_id uuid NOT NULL,
  role text NOT NULL DEFAULT 'primary' CHECK (role IN ('primary', 'support')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT pm_assignment_once UNIQUE (tenant_id, pm_occurrence_id, person_id),
  CONSTRAINT pm_assignment_occurrence_tenant_fk FOREIGN KEY (tenant_id, pm_occurrence_id)
    REFERENCES pm_occurrence (tenant_id, id) ON DELETE CASCADE,
  CONSTRAINT pm_assignment_person_tenant_fk FOREIGN KEY (tenant_id, person_id) REFERENCES person (tenant_id, id)
);
CREATE INDEX pm_assignment_person_idx ON pm_assignment (tenant_id, person_id);

-- ---------------------------------------------------------------------------------------------------------------------
-- 3. Manpower planner (after Bhavin's Manpower Planner v0.9.0): production people placed on positions per shift.
-- `roster_entry` stays what it is, the dated on-call ladder of maintenance; this is the standing staffing board of
-- production, a different question with different rows. The three production shifts overlap by 30 minutes, so they
-- are a `setting` (`roster_shifts`), not `shift` rows: every breakdown is filed under the one `shift` its time falls in,
-- and overlapping rows there would file it under two.
-- ---------------------------------------------------------------------------------------------------------------------

-- What the planner needs to know about a person, all optional (NULL is "not surveyed"). `machine_group` is the group of
-- machines the person can run, in the words of `machine.category`. `fixed_shift` is a roster shift code the person
-- never rotates out of. `roster_role` is the planner's hierarchy (a `list_item` of list `roster_role`).
ALTER TABLE person ADD COLUMN employee_code text
  CHECK (employee_code IS NULL OR (btrim(employee_code) <> '' AND char_length(employee_code) <= 40));
ALTER TABLE person ADD COLUMN employment_type text
  CHECK (employment_type IS NULL OR employment_type IN ('permanent', 'contract', 'apprentice'));
ALTER TABLE person ADD COLUMN max_shift_hours smallint
  CHECK (max_shift_hours IS NULL OR max_shift_hours BETWEEN 1 AND 16);
ALTER TABLE person ADD COLUMN works_sunday boolean;
ALTER TABLE person ADD COLUMN two_machines boolean;
ALTER TABLE person ADD COLUMN machine_group text;
ALTER TABLE person ADD COLUMN fixed_shift text
  CHECK (fixed_shift IS NULL OR fixed_shift ~ '^[A-Za-z0-9_-]{1,8}$');
ALTER TABLE person ADD COLUMN roster_role text;
CREATE UNIQUE INDEX person_employee_code_unique ON person (tenant_id, employee_code)
  WHERE employee_code IS NOT NULL;

-- A place somebody has to stand: a machine (`kind = 'machine'`, with its machine) or a support post such as deburring,
-- a setter or a cell lead (`kind = 'support'`, no machine). `section` is a sub-area of the cell (copper spray,
-- inspection). `required` is the head count per roster shift code, `{"1": 1, "2": 1, "3": 0}`; a missing or 0 code is
-- "not required in that shift". A machine may have two positions (the planner keeps such rows), so there is no
-- unique key on the machine. Switched off with `active`, never deleted.
CREATE TABLE position (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('machine', 'support')),
  cell text NOT NULL CHECK (btrim(cell) <> ''),
  section text,
  label text NOT NULL CHECK (btrim(label) <> '' AND char_length(label) <= 120),
  machine_id uuid,
  machine_group text,
  required jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(required) = 'object'),
  sort integer NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT position_tenant_id_unique UNIQUE (tenant_id, id),
  CONSTRAINT position_kind_machine CHECK ((kind = 'machine') = (machine_id IS NOT NULL)),
  CONSTRAINT position_machine_tenant_fk FOREIGN KEY (tenant_id, machine_id) REFERENCES machine (tenant_id, id)
);
CREATE INDEX position_cell_idx ON position (tenant_id, cell, sort);
CREATE INDEX position_machine_idx ON position (tenant_id, machine_id) WHERE machine_id IS NOT NULL;

-- The board as it stands now: this person is on this position in this roster shift, for `hours` (8, 10 or 12; NULL is
-- the shift's own length). A person can hold two positions in one shift (two machines), so the key is the triple.
CREATE TABLE placement (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  position_id uuid NOT NULL,
  shift_code text NOT NULL CHECK (shift_code ~ '^[A-Za-z0-9_-]{1,8}$'),
  person_id uuid NOT NULL,
  hours smallint CHECK (hours IS NULL OR hours BETWEEN 1 AND 16),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT placement_once UNIQUE (tenant_id, position_id, shift_code, person_id),
  CONSTRAINT placement_position_tenant_fk FOREIGN KEY (tenant_id, position_id)
    REFERENCES position (tenant_id, id) ON DELETE CASCADE,
  CONSTRAINT placement_person_tenant_fk FOREIGN KEY (tenant_id, person_id) REFERENCES person (tenant_id, id)
);
CREATE INDEX placement_person_idx ON placement (tenant_id, person_id);

-- A named copy of the whole board ("As loaded", "3rd shift plan A", the roster of a week): the placements as a list of
-- `{positionId, shiftCode, personId, hours}` (ids only, never names), the planner's own totals in `summary`, and who
-- approved it. Loading a snapshot rewrites `placement`; comparing two reads only these rows.
CREATE TABLE plan_snapshot (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (btrim(name) <> '' AND char_length(name) <= 120),
  placements jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(placements) = 'array'),
  summary jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(summary) = 'object'),
  taken_by_person_id uuid,
  approved_by_person_id uuid,
  approved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT plan_snapshot_approval_pair CHECK ((approved_by_person_id IS NULL) = (approved_at IS NULL)),
  CONSTRAINT plan_snapshot_taker_tenant_fk FOREIGN KEY (tenant_id, taken_by_person_id)
    REFERENCES person (tenant_id, id),
  CONSTRAINT plan_snapshot_approver_tenant_fk FOREIGN KEY (tenant_id, approved_by_person_id)
    REFERENCES person (tenant_id, id)
);
CREATE INDEX plan_snapshot_created_idx ON plan_snapshot (tenant_id, created_at);

-- ---------------------------------------------------------------------------------------------------------------------
-- 4. Conversation attached to work. A thread sits on one ticket, one planned PM or one machine; a `room` is a thread
-- with a title and no work object, made by an admin. Messages are a store of their own, apart from `ticket_event`
-- (which stays the ticket's audit trail), with their own retention by `created_at`.
-- ---------------------------------------------------------------------------------------------------------------------

-- `last_seq` is the number of the newest message; it is taken under a row lock on the thread, as `ticket.last_event_seq`
-- is, so two phones never get the same number. Unread for a member is `last_seq - last_read_seq`.
CREATE TABLE thread (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('ticket', 'pm', 'machine', 'room')),
  ticket_id uuid,
  pm_occurrence_id uuid,
  machine_id uuid,
  title text CHECK (title IS NULL OR (btrim(title) <> '' AND char_length(title) <= 120)),
  last_seq integer NOT NULL DEFAULT 0 CHECK (last_seq >= 0),
  last_message_at timestamptz,
  created_by_person_id uuid,
  archived_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT thread_tenant_id_unique UNIQUE (tenant_id, id),
  -- Exactly the one link its kind names, and a title exactly when it is a room.
  CONSTRAINT thread_target CHECK (
    (kind = 'ticket') = (ticket_id IS NOT NULL)
    AND (kind = 'pm') = (pm_occurrence_id IS NOT NULL)
    AND (kind = 'machine') = (machine_id IS NOT NULL)
    AND (kind = 'room') = (title IS NOT NULL)
  ),
  CONSTRAINT thread_ticket_tenant_fk FOREIGN KEY (tenant_id, ticket_id) REFERENCES ticket (tenant_id, id),
  CONSTRAINT thread_pm_occurrence_tenant_fk FOREIGN KEY (tenant_id, pm_occurrence_id)
    REFERENCES pm_occurrence (tenant_id, id),
  CONSTRAINT thread_machine_tenant_fk FOREIGN KEY (tenant_id, machine_id) REFERENCES machine (tenant_id, id),
  CONSTRAINT thread_creator_tenant_fk FOREIGN KEY (tenant_id, created_by_person_id)
    REFERENCES person (tenant_id, id)
);
-- One thread per work object.
CREATE UNIQUE INDEX thread_ticket_unique ON thread (tenant_id, ticket_id) WHERE ticket_id IS NOT NULL;
CREATE UNIQUE INDEX thread_pm_occurrence_unique ON thread (tenant_id, pm_occurrence_id)
  WHERE pm_occurrence_id IS NOT NULL;
CREATE UNIQUE INDEX thread_machine_unique ON thread (tenant_id, machine_id) WHERE machine_id IS NOT NULL;
CREATE INDEX thread_recent_idx ON thread (tenant_id, last_message_at);

-- One message. `seq` orders it in its thread. A `system` message is posted by the app when work changes (raised,
-- started, paused for a spare, running again) and carries ids in `payload`, never names; a `text` message has an author.
-- `client_key` is made on the phone, so a message sent twice from a weak signal is stored once. A message is edited or
-- withdrawn (`deleted_at`, body blanked by the app), never deleted by the app role. Photos, voice notes and documents
-- are `file` rows that point here.
CREATE TABLE message (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  thread_id uuid NOT NULL,
  seq integer NOT NULL CHECK (seq > 0),
  kind text NOT NULL DEFAULT 'text' CHECK (kind IN ('text', 'system')),
  author_person_id uuid,
  login_id uuid,
  body text CHECK (body IS NULL OR char_length(body) <= 4000),
  body_lang text CHECK (body_lang IS NULL OR body_lang ~ '^[a-z]{2}(-[A-Za-z]{4})?$'),
  payload jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(payload) = 'object'),
  client_key text CHECK (client_key IS NULL OR char_length(client_key) BETWEEN 1 AND 80),
  edited_at timestamptz,
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT message_tenant_id_unique UNIQUE (tenant_id, id),
  CONSTRAINT message_thread_seq_unique UNIQUE (tenant_id, thread_id, seq),
  CONSTRAINT message_client_key_unique UNIQUE (tenant_id, thread_id, client_key),
  CONSTRAINT message_author CHECK (kind = 'system' OR author_person_id IS NOT NULL),
  CONSTRAINT message_thread_tenant_fk FOREIGN KEY (tenant_id, thread_id)
    REFERENCES thread (tenant_id, id) ON DELETE CASCADE,
  CONSTRAINT message_author_tenant_fk FOREIGN KEY (tenant_id, author_person_id) REFERENCES person (tenant_id, id),
  CONSTRAINT message_login_tenant_fk FOREIGN KEY (tenant_id, login_id) REFERENCES login (tenant_id, id)
);
CREATE INDEX message_created_idx ON message (tenant_id, created_at);

-- Who is in a thread and how far they have read. For a room this is the membership an admin sets (`role`); for a
-- thread on work the row appears when a person first reads or posts, and holds their read marker and mute.
CREATE TABLE thread_member (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  thread_id uuid NOT NULL,
  person_id uuid NOT NULL,
  role text NOT NULL DEFAULT 'member' CHECK (role IN ('member', 'admin')),
  last_read_seq integer NOT NULL DEFAULT 0 CHECK (last_read_seq >= 0),
  muted boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT thread_member_once UNIQUE (tenant_id, thread_id, person_id),
  CONSTRAINT thread_member_thread_tenant_fk FOREIGN KEY (tenant_id, thread_id)
    REFERENCES thread (tenant_id, id) ON DELETE CASCADE,
  CONSTRAINT thread_member_person_tenant_fk FOREIGN KEY (tenant_id, person_id) REFERENCES person (tenant_id, id)
);
CREATE INDEX thread_member_person_idx ON thread_member (tenant_id, person_id);

-- An attachment is a `file` that names its message. `document` is an office file or a PDF somebody shared (the allowed
-- types are the conversation module's list; drawing files are refused there).
ALTER TABLE file ADD COLUMN message_id uuid;
ALTER TABLE file ADD CONSTRAINT file_message_tenant_fk FOREIGN KEY (tenant_id, message_id)
  REFERENCES message (tenant_id, id);
CREATE INDEX file_message_idx ON file (tenant_id, message_id) WHERE message_id IS NOT NULL;
ALTER TABLE file DROP CONSTRAINT file_kind_check;
ALTER TABLE file ADD CONSTRAINT file_kind_check
  CHECK (kind IN ('pdf', 'photo', 'voice', 'signature', 'import', 'logo', 'document'));

-- ---------------------------------------------------------------------------------------------------------------------
-- 5. Dashboards people arrange themselves: which cards a role or a person sees, in which order and size. The table is
-- `dashboard`, not `board`, because "board" already means the TV live board and the `board` sign-in role. The cards are
-- a catalogue in code; a dashboard only names them, so the list lives on the row:
-- `[{widget, shape, scope, w, h, x, y}]`, 24 at most (the screen warns past 12). Owned by a role (what everyone with
-- that role opens to; role `board` is the TV) or by a person, never both.
-- ---------------------------------------------------------------------------------------------------------------------
CREATE TABLE dashboard (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (btrim(name) <> '' AND char_length(name) <= 80),
  owner_person_id uuid,
  owner_role text
    CHECK (owner_role IN ('operator', 'technician', 'supervisor', 'head', 'plant_head', 'admin', 'board')),
  items jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(items) = 'array' AND jsonb_array_length(items) <= 24),
  is_default boolean NOT NULL DEFAULT false,
  sort integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT dashboard_one_owner CHECK ((owner_person_id IS NULL) <> (owner_role IS NULL)),
  CONSTRAINT dashboard_owner_tenant_fk FOREIGN KEY (tenant_id, owner_person_id) REFERENCES person (tenant_id, id)
);
-- One default dashboard per role and per person: the one that opens first.
CREATE UNIQUE INDEX dashboard_role_default_unique ON dashboard (tenant_id, owner_role) WHERE is_default AND owner_role IS NOT NULL;
CREATE UNIQUE INDEX dashboard_person_default_unique ON dashboard (tenant_id, owner_person_id)
  WHERE is_default AND owner_person_id IS NOT NULL;
CREATE INDEX dashboard_person_idx ON dashboard (tenant_id, owner_person_id) WHERE owner_person_id IS NOT NULL;

-- ---------------------------------------------------------------------------------------------------------------------
-- 6. Glossary. A term already is an alias (`source`) of one agreed spelling (`english`) in a language (`direction`);
-- voice entry in Hindi needs Hindi in Devanagari and in Latin letters.
-- ---------------------------------------------------------------------------------------------------------------------
ALTER TABLE glossary_term DROP CONSTRAINT glossary_term_direction_check;
ALTER TABLE glossary_term ADD CONSTRAINT glossary_term_direction_check
  CHECK (direction IN ('gu', 'gu-Latn', 'hi', 'hi-Latn', 'en'));

-- ---------------------------------------------------------------------------------------------------------------------
-- 7. Row-level security, the tenant policy, the backup reader's policy (0016) and the app grants. History tables get
-- no DELETE for the app role: a spare, an issue, a position, a planned PM, a thread and a message are switched off,
-- voided, cancelled, archived or withdrawn, never removed.
-- ---------------------------------------------------------------------------------------------------------------------
DO $$
DECLARE t text;
BEGIN
  FOR t IN SELECT unnest(ARRAY['spare', 'spare_issue', 'pm_occurrence', 'pm_assignment', 'position', 'placement',
    'plan_snapshot', 'thread', 'message', 'thread_member', 'dashboard'])
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON %I USING (tenant_id = NULLIF(current_setting(''app.tenant_id'', true), '''')::uuid) WITH CHECK (tenant_id = NULLIF(current_setting(''app.tenant_id'', true), '''')::uuid)',
      t
    );
    EXECUTE format('GRANT SELECT, INSERT, UPDATE ON %I TO app_user', t);
    EXECUTE format('GRANT SELECT ON %I TO app_backup', t);
    EXECUTE format('CREATE POLICY backup_read ON %I FOR SELECT TO app_backup USING (true)', t);
  END LOOP;
END $$;
GRANT DELETE ON pm_assignment, placement, plan_snapshot, thread_member, dashboard TO app_user;

-- ---------------------------------------------------------------------------------------------------------------------
-- 8. Erased stays erased. When a person is erased (the row gets its erasure hash, 0013) the roster columns added above
-- are cleared on the same row, and the person's name, short name, number and own usernames are replaced in every
-- message body and every room title of the plant, with the whole-word rule of `erase_person` and of 0014's notes
-- trigger. It runs as the router role, as those do, so the router role gets exactly this much on `message` and `thread`.
-- ---------------------------------------------------------------------------------------------------------------------
GRANT SELECT (tenant_id, body), UPDATE (body, updated_at) ON message TO app_router;
CREATE POLICY router_definer ON message TO app_router USING (true) WITH CHECK (true);
GRANT SELECT (tenant_id, title), UPDATE (title, updated_at) ON thread TO app_router;
CREATE POLICY router_definer ON thread TO app_router USING (true) WITH CHECK (true);
CREATE FUNCTION person_erased_scrub_work() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE pat text;
BEGIN
  -- Only an operator in the router role erases a person (D24); a stray write of the hash by the app role scrubs nothing.
  IF NOT pg_has_role(session_user, 'app_router', 'member') THEN RETURN NEW; END IF;
  NEW.employee_code := NULL;
  NEW.employment_type := NULL;
  NEW.max_shift_hours := NULL;
  NEW.works_sunday := NULL;
  NEW.two_machines := NULL;
  NEW.machine_group := NULL;
  NEW.fixed_shift := NULL;
  NEW.roster_role := NULL;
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
    -- 'Former staff' can be longer than the name it replaces. The result is cut to the column's own limit, so a full
    -- message or title can never make the length check fail and undo the erasure.
    UPDATE message SET body = left(regexp_replace(body, pat, 'Former staff', 'gi'), 4000), updated_at = now()
    WHERE tenant_id = OLD.tenant_id AND body ~* pat;
    UPDATE thread SET title = left(regexp_replace(title, pat, 'Former staff', 'gi'), 120), updated_at = now()
    WHERE tenant_id = OLD.tenant_id AND title ~* pat;
  END IF;
  RETURN NEW;
END $$;
ALTER FUNCTION person_erased_scrub_work() OWNER TO app_router;
REVOKE ALL ON FUNCTION person_erased_scrub_work() FROM PUBLIC;
CREATE TRIGGER person_erased_scrubs_work BEFORE UPDATE OF erasure_hash ON person
  FOR EACH ROW WHEN (OLD.erasure_hash IS NULL AND NEW.erasure_hash IS NOT NULL)
  EXECUTE FUNCTION person_erased_scrub_work();

ALTER TABLE file FORCE ROW LEVEL SECURITY;
ALTER TABLE glossary_term FORCE ROW LEVEL SECURITY;

COMMIT;
