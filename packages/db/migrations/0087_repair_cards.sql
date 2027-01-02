-- Migration 0087: a manual's alarm rows become repair cards, checked by a person per machine (ADR 0167).
-- A Find a fix answer today is the alarm row as read: conditions shown as steps, sensor codes as prose, nothing about
-- who may do a step or with the power on or off. A repair card is the same row in typed form (meaning, the conditions
-- that raise the alarm, the steps, each step's power state, role and hazard, each signal with its expected value and
-- sign), kept on the row it came from so it needs no new table: `document_chunk` already holds the row, its code, its
-- page, its manual's version and the `restricted` flag. A card is `read` (by machine), `checked` (a person set every
-- step's power state, role and hazard) or `blocked` (the two readers disagree on a code or sign on its page, or it
-- touches a guard or interlock). It is shown with steps only on the machines a person checked it on, because one manual
-- covers machines with different controls (HMC-2 on a Fanuc 21i, HMC-3 on a 0i).
-- approved-by: ADR 0167 and the PR review on this file (Nimish, thread "Turn manuals into guided repair help", 2 Jan 2027
--   07:07 UTC: "if the council also gives a go ahead, then go ahead and start building this"; council cleared it 07:10 UTC).
--   Additive: new nullable or defaulted columns on `document_chunk`; no existing row is read, rewritten or removed.
-- backup: none needed, no existing row changes. Revert: packages/db/migrations/down/0087_repair_cards.down.sql.
BEGIN;
SET LOCAL lock_timeout = '5s';

ALTER TABLE document_chunk
  -- The card as JSON (shape: packages/domain/src/repair-cards/card.ts, version 1); null for a passage.
  ADD COLUMN card jsonb CHECK (card IS NULL OR (jsonb_typeof(card) = 'object' AND octet_length(card::text) <= 65536)),
  ADD COLUMN card_status text NOT NULL DEFAULT 'read' CHECK (card_status IN ('read', 'checked', 'blocked')),
  -- Why a card is blocked, in fixed words: 'codes_unsure', 'sign_unsure', 'restricted', 'interlock', 'wrong_reported'.
  ADD COLUMN card_blocked text[] NOT NULL DEFAULT '{}'
    CHECK (cardinality(card_blocked) <= 10 AND array_to_string(card_blocked, ',') ~ '^([a-z_]{1,30}(,[a-z_]{1,30})*)?$'),
  -- The machines a person checked the card on; steps show on those machines only.
  ADD COLUMN card_machine_ids uuid[] NOT NULL DEFAULT '{}' CHECK (cardinality(card_machine_ids) <= 200),
  ADD COLUMN card_checked_by_login_id uuid,
  ADD COLUMN card_checked_at timestamptz,
  ADD CONSTRAINT document_chunk_card_checked_login_tenant_fk FOREIGN KEY (tenant_id, card_checked_by_login_id)
    REFERENCES login (tenant_id, id) ON DELETE SET NULL (card_checked_by_login_id),
  ADD CONSTRAINT document_chunk_card_kind CHECK (card IS NULL OR kind IN ('alarm', 'signal')),
  ADD CONSTRAINT document_chunk_card_checked CHECK (
    card_status <> 'checked' OR (card IS NOT NULL AND card_checked_at IS NOT NULL AND cardinality(card_blocked) = 0)),
  ADD CONSTRAINT document_chunk_card_blocked CHECK ((card_status = 'blocked') = (cardinality(card_blocked) > 0));

CREATE INDEX document_chunk_card_idx ON document_chunk (tenant_id, kind, code) WHERE card IS NOT NULL;

COMMIT;
