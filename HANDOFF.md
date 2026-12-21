# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-21 · **By:** project thread "Make every page load under a second" · **Branch:** claude/project-thread-p8zmn9

## This PR: the API never runs the figures engine inside a read (speed, part 4)

- Cosmos 21 Dec 06:15 UTC: six cold figures reads (dates or year spans with no kept run) each ran the engine (~15-20 s CPU) inside the API; nothing else was answered for ~20 s (emergency check 22.8 s, 13 requests errored).
- `figures-cold.ts`: with `ROLE=api` a cold read's compute throws `ColdFigures`; `figuresRead` (routes.ts) queues the warm job for that key, waits for the kept row (one indexed row every 500 ms, no open transaction, 45 s cap) and serves it; 503 "still being prepared" if it does not come. `ROLE` unset (local, tests) still computes in the read.
- served.ts counts an in-read engine run after it ran, not before.
- Test: `apps/server/test/analytics-figures-cold.test.ts`.

## Done before (same thread)

- PR 1040 figures reply cache + ETag; PR 1042 lazy pages (main 383 -> 168 KB gz); PR 1044 drill by primary key + daily warm keeps priorDate.

## Next

- Whole-plant loads still in requests: fix search (~1.0-1.2 s on Cosmos), compare (~1.0 s), report PDF (~1.2 s). RDS db.t4g.micro 86 MB free (Nimish's call). Re-measure 22 Dec 11:30 IST (scheduled).
