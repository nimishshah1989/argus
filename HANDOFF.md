# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-20 · **By:** project thread "Fix everything in Bhaven's review notes" · **Branch:** claude/project-thread-n6xplc

## Bhaven's review (rows outside the Desk) — this PR: row 40, Back keeps the place

- `ui/v2/kept-place.ts`: `useKeptState(initial, slot)` and `useKeptScrollTop` keep a view's state in sessionStorage under the history entry (`history.state.idx` + path). Slots are named by table title or disclosure label, never `useId` (not stable across remounts).
- `ui/v2/place-keeper.tsx` (`PlaceKeeper`, mounted in `main.tsx`): forgets places of entries after a new push, restores the window scroll on Back (polls for up to 4 s, stops when the reader scrolls).
- `DataTable` keeps sort, filter, search, rows drawn and its scroll; `ShowDetail` keeps open/closed; Breakdown log keeps its query; register keeps "Show all".
- `BackButton` on the machine page (falls back to the Machines register when there is no history). Detail page ✕ becomes a worded Back button top-left, drawer z-index 2 (seed `plan/review-b4b-seed`: drawer.tsx, shell.css, KIT.md, v2.test.ts, e2e 'Close' → 'Back' (incl. desk-order, dashboards, coded-close), ADR 0206, ADR 0205 "50 rows at a time").

## Done before

- PR 1019 (batch 1), 1021 (batch 2 Today), 1022 (batch 3 Settings), 1023 (batch 4 tables scroll, "Rows: N").

## Next

- Batch 5a register layout (tiles, category row, List / analytics, old layers parked) is built in a worktree, then 5b document number/title + Excel as the old export (rows 24, 34).
- Batches 6, 8, 9. Rows on hold: 11, 27, 28, 30, 49, 68, 77; proposals owed for 19, 80, 81.
- Removed elevate.css's 116px table-head offset under page tabs: since batch 4 heads stick inside each table's scroll box, the offset covered rows (live bug from PR 1023, found 20 Dec).
