# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-20 · **By:** project thread "Fix everything in Bhaven's review notes" · **Branch:** claude/project-thread-n6xplc

## Bhaven's review (rows outside the Desk) — this PR: batch 4, row 33

- Tables scroll inside themselves (ADR 0205): `.v2-table-scroll` max-height min(70vh, 640px), header sticky at top 0 of the scroll box. No Next/Previous anywhere.
- `PagedTable` keeps the pages read so far (`useHeldPages`) and asks for the next page when the "Show more rows" bar scrolls into view (`MoreRows`, IntersectionObserver rooted on the scroll box). `DataTable` sorts and filters all rows, draws 50 at a time (`useDrawn`) so the rows-behind page opens fast.
- Count line "Rows: N" (`v2m/v2p/v2tf.showing`); `v2p.page` replaced by `v2p.more`; `analytics.table.previous/next` removed.
- Seed `plan/review-b4-seed`: table.css, all changed unit/holdout/e2e/gallery tests, ADR 0205, UX-RULES rule 14, RESERVED row (0205–0209).

## Done before

- Batch 1 PR 1019 (top bar, sidebar, Park page), batch 2 PR 1021 (Today), batch 3 PR 1022 (Settings beside its menu, row 82).

## Next

- Row 40: Back control on the machine page, Back returns to the same table scroll/filters/sort.
- Batches 5–10 (register, machine page, breakdown log + ticket, explorer, drill-downs, Team). Rows on hold: 11, 27, 28, 30, 49, 68, 77; proposals owed for 19, 80, 81.
- Real-server e2e that read "1–N of N" (breakdowns, forecast, problems, manpower) now read "Rows: N" (seed). Not run locally; CI runs them.
