# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-20 · **By:** project thread "Fix everything in Bhaven's review notes" · **Branch:** claude/project-thread-n6xplc

## This PR: Bhaven's review rows 59-66 (Breakdown explorer second row, Excel on every printed table; ADR 0223)

- Tabs with `under:` (shell-data.ts) draw a second row "Pages in Breakdown explorer" (section-tabs.tsx `SubRow`); nine items in Bhaven's order on existing routes. Age, OEM, Bottleneck left Machines; Money, Forecast left Reports; Shift KPIs went to Park.
- On a1/a2/a3 the old page part is drawn open on top (`mttr-mtbf/OldPage.tsx`, `old-pages.ts`): a2 split by `part=`, a3 four views by `table=`.
- Row 66: `ui/v2/domain/printed-sheet.ts` gives every PrintedDataTable a Download Excel; Age and OEM pages get a page download.
- Seed `plan/review-b8-seed`: tests, e2e, ADR 0223.

## Bhaven's review, where it stands

- Merged: batches 1-4, register 5a-5e (PRs 1032, 1034), machine page (PR 1035). Desk thread: batches 7, 10 merged.
- On hold: 11, 27, 28, 30, 49, 68, 77. Proposals owed: 19, 80, 81. Row 66: column-by-column check against the old files on the same data still to do.

## Next

- Left: rows 18-19 drill-downs (batch 9), proposals 19/80/81, row 66 column check.
