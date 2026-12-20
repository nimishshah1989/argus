# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-20 · **By:** project thread "Fix everything in Bhaven's review notes" · **Branch:** claude/project-thread-n6xplc

## Bhaven's review (rows outside the Desk) — this PR: batch 5a, Machines register layout

- `machines-register/layout.ts`: `byCategorySize` (biggest category first, then natural ID order), `tilesOf` (Total machines = every register but util/dg, Utilities, DG sets; each links `?register=<id>`), `viewWords`.
- View: tiles, category Segmented, List / "<name> analytics" Segmented (`show=` param, since the gallery owns `view=`). `show=breakdowns` keeps the old layered register, linked from Park for later.
- Machines menu: no question line; tabs Machines, Age, Footprint, Energy, Cell moves; OEM and Risk next hidden (parked); Compare moved to the end of the problems tabs.
- Park adds register breakdowns, OEM, Risk next, and "SLA timers on a ticket" (asked by the Desk thread, row 55).
- Seed `plan/review-b5a-seed`: updated unit/e2e/gallery tests, new review-layout.test.ts, ADR 0207, scope coverage in docs/design/v2/scope/machines-register.md.

## Done before

- PR 1019 (batch 1), 1021 (batch 2 Today), 1022 (batch 3 Settings), 1023 (batch 4 tables scroll), 1027 (row 40 Back keeps the place).

## Next

- 5b document number/title + Excel as the old export (rows 24, 34), then 5c (add machine, drill-downs, timeline hover, factory map).
- Batches 6, 8, 9. Rows on hold: 11, 27, 28, 30, 49, 68, 77; proposals owed for 19, 80, 81.
- Not checked in a browser on Cosmos: Back on a phone (touch stops the scroll restore by design).
