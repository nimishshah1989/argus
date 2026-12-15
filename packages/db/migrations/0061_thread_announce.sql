-- Migration 0061: a room can be for announcements only (ADR 0127). Only the room's admins post there; everyone else
-- reads, as in Cosmos Chat's announcement groups.
-- One column on `thread` (0017): `announce`. Only a room can be one; a direct chat never is.
-- No new table (D17's rule, ADR 0082): it is one fact about the room and lives on its row.
-- Apply with scripts/migrate.ts, not raw psql.
-- approved-by: ADR 0127 and the PR review on this file. Additive: one column with a default and one CHECK; no row is
--   rewritten beyond taking the default, and nothing is dropped.
-- backup: none needed for the up (additive, no row changed). Revert:
--   packages/db/migrations/down/0061_thread_announce.down.sql, which drops the column: every announcement room becomes
--   an ordinary room where anyone in it can post. Take a snapshot before a revert.

BEGIN;

-- A stuck deploy must fail, not queue behind a long transaction and block the app behind it.
SET LOCAL lock_timeout = '5s';

ALTER TABLE thread
  ADD COLUMN announce boolean NOT NULL DEFAULT false
    CONSTRAINT thread_announce_room CHECK (NOT announce OR kind = 'room');

COMMIT;
