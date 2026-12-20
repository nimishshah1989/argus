# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-20 · **By:** project thread "Fix everything in Bhaven's review notes" · **Branch:** claude/project-thread-n6xplc

## This PR: Bhaven's review rows 31, 35, 38 (register drill-downs, fleet timeline, factory map; ADR 0220)

- Row 31: controller, make and category splits on the register each open their machines (`machines-register/split-drill.ts`, `SplitDrill.tsx`).
- Row 35: the fleet expansion timeline lists the machines added under each bar (`expansion.ts`, chart tooltip details in the seed).
- Row 38: Machines menu gains Factory map (`?show=map`): cells as blocks with their machines (`factory-map.ts`, `FactoryMap.tsx`).
- Seed `plan/review-b5d-seed`: chart tooltip details (protected chart kit), ADR 0220, menu test, RESERVED.md.

## Bhaven's review, where it stands

- Merged: batches 1-4, register 5a/5b/5c (PR 1032). Desk thread: batches 7, 10 merged.
- Built locally, next PRs one at a time: machine page 6a/6b/6c (rows 39, 41-48, 84; migration 0105, ADRs 0221/0222), then Breakdown explorer second row (rows 59-65).
- On hold: 11, 27, 28, 30, 49, 68, 77. Proposals owed: 19, 80, 81. Row 66 (Excel exports vs the old tool) not started.

## Next

- After this merges: machine page PR (recut onto main; reply-contract pin = main's count + 4).
