-- Migration 0062: a chat member's phone says how far it has received the chat (ADR 0128), so the sender sees
-- "Delivered" before "Read", as in Cosmos Chat.
-- One column on `thread_member` (0017): `last_delivered_seq`, beside `last_read_seq`. It only moves forward.
-- No new table (D17's rule, ADR 0082): it is one fact about a member and lives on the member's row.
-- Apply with scripts/migrate.ts, not raw psql.
-- approved-by: ADR 0128 and the PR review on this file. Additive: one column with a default and one CHECK; no row is
--   rewritten beyond taking the default, and nothing is dropped.
-- backup: none needed for the up (additive, no row changed). Revert:
--   packages/db/migrations/down/0062_member_delivered.down.sql, which drops the column: ticks go back to sent and read.

BEGIN;

-- A stuck deploy must fail, not queue behind a long transaction and block the app behind it.
SET LOCAL lock_timeout = '5s';

ALTER TABLE thread_member
  ADD COLUMN last_delivered_seq integer NOT NULL DEFAULT 0
    CONSTRAINT thread_member_delivered_check CHECK (last_delivered_seq >= 0);

COMMIT;
