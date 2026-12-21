# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-21 · **By:** project thread "Make every page load under a second" · **Branch:** plan/run-single-flight

## This PR: `POST /analytics/run` many at once no longer ends in 500s

- API fuzz thread (21 Dec): 40 calls at once each ran the engine inside one tenant transaction; queued behind the
  others' CPU, a transaction sat idle past the pool's 60 s limit (ADR 0074), Postgres killed it, the save failed.
- Now (routes.ts `storedFigures`): read the plant in a short transaction (`runInput`), run the engine outside
  (`runEngine`), save in a second short one. Calls for the same plant, date and years while one is under way share
  its answer. `runForTenant` keeps its one-transaction shape for the worker.
- Built on plan/engine-faster (PR 1077); merge that first. No web screen calls this route today.
- Test: `apps/server/test/analytics-run-shared.test.ts` (12 at once start one run; fails without the sharing).

## Next

- Speed thread: figures reply ~6.6 MB raw (a10-problems 5 MB, data-checklist 3 MB, breakdown-log 2 MB of the run);
  splitting it per screen is the next big win and needs a design pass.
