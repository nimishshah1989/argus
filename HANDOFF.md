# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2027-01-01 · **By:** project thread "Keep the Desk menu simple" · **Branch:** claude/project-thread-f7hvmr

## This PR: the Desk has six tabs (Report and Live become buttons)

- Nimish chose "Make both buttons (6 tabs)" on a card, 1 Jan 08:53Z (ADR 0460).
- `desk/tab-bar.tsx`: Report and Live left TABS. `desk/Frame.tsx` DeskHead: "Report a problem" (→ /floor) at the right
  of the head row on every Desk page; "Live board" (→ /desk/board) beside it on Team. CSS `.v2-desk-head-actions`.
- Seed plan/desk-six-tabs-seed-2 7e90c9e: e2e desk-lists, landing, board; gallery desk-order + board-settings-order
  lists; scope row in docs/design/v2/scope/desk.md; ADR 0460; RESERVED row DeskTabs.
- Checked locally: typecheck, desk/board/nav unit tests, gallery desk-order + board-settings-order (11 pass).
- Not run locally: e2e (needs Postgres), full gallery.

## Blocked

- Nothing merges on 1 Jan (Cosmos training day; a merge to main deploys there).

## Next

- This thread walks leave (PR 1350), travel, plant tasks (PR 1351) and this change together in one local copy.
