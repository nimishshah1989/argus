# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-21 · **By:** project thread "Make every page load under a second" · **Branch:** plan/engine-faster

## This PR: a figures run takes about a quarter less time

- Load test (finding 3): cold figures reads queue one at a time in the worker, so the time of one run decides how
  long the last of a burst waits. CPU profile of `run()` at 5 years / 6,750 breakdowns: `dailyPattern` and
  `perMachine` (today-drills.ts) filtered the whole log once per day / per machine; problem-group regexes ran again
  for the same text in every figure that classifies reports.
- Now: one pass by date and by machine; `firstMatch` keeps the answer per text (cleared past 50,000 texts);
  `runForTenant` reads the plant through `engineDataNow` (frozen, reused until the data stamp changes).
- Local bench, same input: 1.68-2.10 s a run before, 1.17-1.55 s after; output byte-identical (`cmp`, two dates).
- Test: `apps/server/test/analytics-run-reuses-load.test.ts`.

## Next

- The rest of a run is mostly the forecast Monte Carlo (2,000 draws per machine, fixed draw order): left as is.
- Smaller figures reply (6.6 MB raw) is still open in the speed thread.
