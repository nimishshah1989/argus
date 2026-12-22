# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-22 · **By:** project thread "Make every page load under a second" · **Branch:** plan/compare-recent-load

## This PR: Compare stops reloading the whole plant after every write

- Cosmos 22 Dec 06:00Z (read-only logs, since d42d4ddf): every route p99 under 0.4 s; the one call over 1 s was
  `GET /analytics/compare` at 1.34 s. Cause: `engineDataNow` reloads the whole plant in the request after any write.
- Now Compare reads through `engineDataRecent` (engine-data-cache.ts, ADR 0271): the kept load answers, the new one
  loads behind the reply; the reply says `stale: true` and the page reads again after 2 s (up to 5 times).
  Fix Finder unchanged (fresh after a write).
- Local Cosmos-sized plant: Compare right after a write 0.30-0.36 s → 0.05 s.
- Unverified on Cosmos until deployed; re-measure after the 22 Dec working day (scheduled 14:00Z).

## Next

- Speed thread: Cosmos re-measure 22 Dec evening; Breakdowns phone Lighthouse (84-88 on CI runners).
