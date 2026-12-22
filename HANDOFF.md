# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-22 · **By:** project thread "Fix everything in Bhaven's review notes" · **Branch:** claude/project-thread-n6xplc

## This PR: "This year" means this year (Bhaven's 22 Dec notes, row 17)

- Seed `plan/review-thisyear-seed`: ADR 0228.
- Engine (`packages/domain/src/analytics/engine.ts`): with a data-from date set and no span named, the default read
  starts at the later of that date and 1 January of the run's year. No data-from date: unchanged (many-years tests).
- Cosmos (data-from 2026-01-01 since the history load): no headline changes in 2026; from 1 Jan 2027 the default
  reads 2027. Demo (data-from = its first day, Dec 2025): Today 555 → 534 breakdowns.
- Annual report (tester): headline sums only the report year's months of the chart (ADR 0064 chart keeps every
  year); period "1 January to <date> <year>"; Reports question "How the month and the year went" (seed pins 4 tests).
- Tested: domain 1,408 pass (new default-read-this-year.test.ts fails without the fix), history-load + analytics
  figures + board-today server tests 53 pass.
- Unverified: Cosmos's stored data-from date read directly (inferred from infra/STAGING.md and the DB copy).

## Before this

- PR 1128 (3cbf8f86): Settings lists for the factory setup (row 36, ADR 0227), Today's year note (row 17).

## Next

- Refresh `/mnt/project-files/bhaven-review/bhaven-review-status.xlsx` once this is live.

## Also in this PR (22 Dec, coordinator: one PR with the calendar fix)

- Monthly report and PM dates calendars keep all seven weekday columns (kit `HeatMatrixData.calendar`, seed plan/calendar-weekdays-seed merged into plan/review-thisyear-seed).
- Demo seed fills machine categories (tag = kind code) and DG capacities, so Add machine pickers are not empty after the nightly reset.
