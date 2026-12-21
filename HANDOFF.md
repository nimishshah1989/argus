# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-21 · **By:** project thread "Fix everything in Bhaven's review notes" · **Branch:** claude/project-thread-n6xplc

## This PR: Bhaven's review row 18 (Today drill-downs; ADR 0225)

- Engine keys `dashboard.drills` (rows as columns, split by cell with the cards' rules, monthly shares, days, per machine) and `dashboard.drills-free` (as-of); both out of the widget catalogue. `today-drills.test.ts` pins each total to its card.
- Face `screens/v2/today-drill/` (model.ts picks the page; entries.ts, pages.ts, machine-pages.ts build them); route `/analytics/today/drill/:kind`; Today cards link there with `?years=` carried (`withYears`).
- Seed `plan/review-b18-seed`: ADR 0225 and the test pins (excluded figures, many years, plant events, widget catalogue, dashboard, regions, fidelity, destinations).
- Unverified: the Plant BD % and Fleet availability cards count downtime of every non-excluded machine but hours of production machines only; the page shows those cells with a dash. Worth checking on Cosmos.

## Bhaven's review, where it stands

- Merged: batches 1-4, register 5a-5e, machine page (1035), explorer rows 59-66 (1037), row 85 (1038), row 81 (1041). Desk thread: batches 7, 10; owns rows 69 and 72.
- On hold: 11, 27, 28, 30, 49, 68, 77. Waiting on Bhaven: 19, 77, 80. Row 66 column check waits on the 20 Dec export.
- Status sheet: /mnt/project-files/bhaven-review/bhaven-review-status.xlsx (built by a script in the thread; refresh once 18, 81, 85, 69, 72 are live).

## Next

- After row 18 is live: refresh the status sheet and report.
- Local: gallery "each page opens the tickets behind it" (analytics-breakdown-pages.spec.ts:237) fails locally on untouched main too.
