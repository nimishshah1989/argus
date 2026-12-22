# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-22 · **By:** project thread "Make every page load under a second" · **Branch:** plan/compare-boot-load

## This PR: the API loads its plants when it starts

- Cosmos working day 22 Dec 03:30-14:00 UTC (read-only logs): 13,455 calls, p99 0.16 s, 0 errors; 3 calls over 1 s.
  Compare after PR 1120 is 0.12-0.14 s except the first read after a restart (1.14 s): no kept plant load yet, so it
  loads the whole plant in the request. 11 restarts (deploys) that day.
- Now `loadPlantsOnStart` (analytics/engine-data-cache.ts) runs after `app.listen` in API/all roles: each plant
  (at most the 4 kept) loads once in the background; a failure logs. ADR 0271 updated.
- Local Cosmos-sized plant, ROLE=api, first Compare after start: 1.42 s → 0.14 s.
- Test: analytics-plants-load-on-start.test.ts.

## Next

- Speed thread: the one other slow call was action-center 1.09 s once (03:38 UTC, cause unchecked).
