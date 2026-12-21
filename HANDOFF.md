# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-21 · **By:** project thread "Make every page load under a second" · **Branch:** plan/dashboards-lazy-years

## This PR: My dashboard reads only the years its cards ask for

- Load-test re-run on 8f75587b (21 Dec): Dashboards p99 12.2 s at 3x (p95 270 ms). All slow reads were
  `GET /analytics/figures?years=…` in the first seconds after a restart: the page read `?years=all` and every single
  year up front, each a whole engine run the worker builds one after another, so each read waited behind the last.
- Those reads only fed a card's settings when someone tries another span. Now `useFiguresFor` (dashboards/Page.tsx)
  reads the saved cards' own years up front and any other span when a card's settings first ask for it; while that
  span loads, the settings offer the page's own choices (View.tsx).
- Local Cosmos-sized plant, cold after a restart: first visit 19.4 s → 2.0 s; figures bytes 33 MB → 6.5 MB (one read).
  Picking 2025 in a card's settings reads `?years=2025` then and keeps the choice.
- Unverified on Cosmos until deployed.

## Next

- Speed thread: PR 1100 (figures in parts), Breakdowns phone score, Cosmos per-page p99 check 22 Dec 11:30 IST.
