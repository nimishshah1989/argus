# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-20 · **By:** project thread "Fix everything in Bhaven's review notes" · **Branch:** claude/project-thread-n6xplc

## Bhaven's review (rows outside the Desk) — this PR: batch 5, Machines register (rows 24, 25, 29, 32, 34, 36, 37)

- 5a (ADR 0207): three tiles, category row, list first (biggest category first) and a separate analytics view per category (`show=analytics`); the breakdown view (`show=breakdowns`), OEM and Risk next parked on Park for later.
- 5b (ADR 0208): document title and number per register in setting `audit.forms` (`title` new), exposed as `/config` `docHeads`; `screens/v2/doc-head/` (DocHead live, DocHeadBar pure) — reusable for the Breakdown log (row 51, Desk thread). `GET /reports/workbook.xlsx?part=machines` = the old machines export (5 sheets). Fixed: CNC Machine Master printed Year..Cell under the controller columns.
- 5c (ADR 0209): Add machine (`machines-register/AddMachine.tsx`) with every register field; nameplate fields on the machine contract; length/width/conveyor/efficiency into `metadata` on create.
- Park adds: SLA timers on a ticket (row 55), Breakdown log pulse tiles (row 52), both asked by the Desk thread.
- Seed `plan/review-b5-seed` = all three batches' seeds with main merged in; build after it = 5c code only.

## Done before

- PR 1019, 1021, 1022, 1023, 1027 (Back keeps the place). Desk thread's PR 1031 (rows 83, 53) merged before this one; the seed carries main at b1dff6b.

## Next

- Built, waiting their turn: 5d (row 31 drill-downs, row 35 timeline tooltip), 5e (row 38 factory map, ADR 0220), 6a (machine page order, copy nameplate, key figures, rows 39–43, 46–48), 6b (PM plan, AMC/warranty, legal compliance on the machine page, rows 44, 45).
- Then row 84 (PM planning, warranty/AMC/legal, documents on the machine page), batches 8, 9.
- On hold: 11, 27, 28, 30, 49, 68, 77; proposals owed for 19, 80, 81.
