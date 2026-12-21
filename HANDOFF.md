# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-21 · **By:** project thread "Load test on a Cosmos-sized plant" · **Branch:** claude/project-thread-42xw2f

## This PR: an honest load test at Cosmos's size (scorecard step 13)

- `pnpm load:plant` = `demo:create --machines 196 --years 2`: the demo generator at Cosmos size (195 machines, ~6,340
  invented breakdowns; Cosmos 196 / 6,451). Demo unchanged at size 1 (pinned by the existing 534-row test).
  History over 2,000 tickets loads in import batches of 2,000 (the importer's payload limit).
- `tools/load/k6-plant.js` + `pages.js`: per-role page visits with each page's reads as recorded from a production
  build in a browser, the app's 5 s / 30 s polls, browser ETags, optional cold-figures storm (`COLD=6`). Refuses
  non-local hosts and anything containing "cosmos". How to run: `tools/load/README.md`.
- Results: `tools/load/results-2026-12-21.md`. 3x a fully busy plant (78 users) passes on every page but Desk team
  view (1.8 s). Six cold figures reads at once each minute push every page that shows figures to 4-25 s p99 (Desk and
  Floor stay under 1 s); at 200 users with no cold reads, six figures pages pass 1 s (8-18 s).
- Root cause found (not fixed, handed to thread "Make every page load under a second"): `served.ts` `KEEP_DATES = 8`
  kept runs per plant across dates AND year spans; cold dates evict Today's runs, which then wait in the worker queue.
  Also: Desk team view reads every closed ticket (32 sequential requests) on open and every 30 s.

## Gotchas

- Run API and worker with the same `GIT_COMMIT` (40-hex), else each process stamps runs differently and they re-warm forever.
- k6 binary: github.com/grafana/k6 releases tarball. `demo.localhost` must resolve (add to /etc/hosts) for Playwright.

## Next

- Speed thread: PR 1073 keeps the newest date and a month before it when pruning (finding 1); team view and serial
  cold reads next. Its fix does not protect the four dashboards year spans; re-run will show if that matters.
- Re-run after the speed thread's fixes: same commands, compare with results-2026-12-21.md.
