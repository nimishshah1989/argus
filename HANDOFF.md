# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-21 · **By:** project thread "Make every page load under a second" · **Branch:** plan/desk-closed-window

## This PR: the Desk team view reads only its 30-day window

- Load test (tools/load/results-2026-12-21.md, finding 2): the team view read every closed ticket, 32 pages of 200,
  again on every 30 s refetch: 1.2 s at 26 users, 4.1 s at 200. The list is ordered by `updated_at`, which an
  import sets for all history at once, so the client's "whole page older than 30 days" stop never fired.
- `GET /tickets?since=<instant>`: tickets still going, plus those closed or cancelled at or after it.
- `useTicketWindow` sends `since` (rounded down to the hour so the query key is stable); the screens' own window
  filter still decides the edge. Test: `apps/server/test/tickets-list-since.test.ts`.

## Next

- Speed thread still open: delayed prefetch (Floor on phones), cold figures reads one at a time in the worker,
  6.6 MB figures reply, machine page asks /settings/registers and a head gets 403.
- Re-measure on Cosmos after deploy; the load-test thread re-runs k6.
