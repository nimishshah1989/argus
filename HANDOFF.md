# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-21 · **By:** project thread "Make every page load under a second" · **Branch:** plan/served-keep-today

## This PR: kept figures runs no longer evict Today (speed, part 8, plan/ branch)

- Load-test thread (PR 1065, tools/load/results-2026-12-21.md): KEEP_DATES = 8 runs per plant were shared by dates and
  year spans, newest computed first; six cold dates evicted Today's runs and Today went cold behind them in the
  worker queue (warm analytics p99 6-26 s at 78 users; at 200 users runs evicted each other).
- served.ts PRUNE_SQL: a run is dropped only if it is outside the 8 newest computed AND is not its span's newest date
  or the date COMPARE_DAYS before it. Worst case rows = 8 + 2 per span key.
- Test change (plan/ branch; Nimish's standing yes for speed plan/ branches, 21 Dec 08:23Z): analytics-served.test.ts
  "keeps at most eight dates" -> "keeps the eight newest runs, and never drops the newest date or the one a month
  before it".

## Next

- Same load report, still open: Desk team view reads every closed ticket (32 x 200 rows, again on each 30 s
  refetch); cold reads queue one at a time in the worker (6th waits ~25 s); figures reply ~6.6 MB raw on first
  open; machine page asks settings/registers and a head gets 403.
- Speed PRs in flight: 1063 (Gujarati on demand), 1064 (chart width gate), next: delayed page prefetch (Floor phone).
- Re-measure Cosmos per-page p99 22 Dec 11:30 IST (scheduled).
