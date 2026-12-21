# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-21 · **By:** project thread "Make every page load under a second" · **Branch:** claude/project-thread-p8zmn9

## This PR: Fix Finder and Compare read the plant once per data change (speed, part 5)

- `engine-data-cache.ts`: `engineDataNow(tx, tenant)` keeps the whole-plant `loadEngineData` per tenant keyed by `dataStamp` (same stamp as the kept figures run), deep-frozen so a reader can't change the next request's data; up to 4 plants per process. fix-search-route.ts and compare-route.ts use it.
- Local, 6,750 tickets: load ~120-170 ms per request -> stamp ~12 ms. Fix search compute itself (~150 ms local, buildIndex per request) is untouched.
- Test: `apps/server/test/analytics-engine-data-cache.test.ts` (one load for repeated reads, a new one after a write).
- Not in this PR: chart redraw on drawer open (fix in project files perf/chart-width-gate.patch; use-chart.ts is protected, waits on Nimish's yes for a plan/ branch).

## Done before (same thread)

- PR 1050 no engine runs in API reads; PR 1040 figures reply cache + ETag; PR 1042 lazy pages (main 383 -> 168 KB gz); PR 1044 drill by primary key + daily warm keeps priorDate.

## Next

- Whole-plant loads still in requests: report PDF/workbook/audit pack (~1.2 s). Phone Lighthouse: Today 72, Breakdowns 77, Floor 82 (targets Floor 90, others 80). RDS db.t4g.micro 86 MB free (Nimish's call). Re-measure 22 Dec 11:30 IST (scheduled).
