# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-21 · **By:** project thread "Make every page load under a second" · **Branch:** plan/figures-lite

## This PR: the figures read in parts (ADR 0262)

- `GET /analytics/figures?part=light` sends every figure but `a10-problems`, `data-checklist` and `breakdown-log`,
  each list of ids once (`idSets` + `drill.set`) and `checklistCount`. `?part=<heavy key>` sends that one figure.
  No part = the whole reply, as before. Server: `figures-part.ts`; cache key and tag per part (`figures-body.ts`).
- Web reads `light` everywhere (`analytics-figures.ts`); `liveReply(client, heavy)` merges heavy parts in
  (`figures/live.ts`). Callers naming a heavy figure: problem-analysis, data-checklist (+a10 for cleanup),
  breakdown-log (register + Page), rows-behind (by address), custom dashboards (data-checklist).
- `?part=meta` (no figure, dates + count) feeds the shell (header badge, year picker) and the refresh watch, so the
  Breakdown log reads only its own figure (`liveReply(client, ['breakdown-log'], { light: false })`); its Excel sheet
  is built on click.
- Five-year bench: light 1.28 MB raw / 368 KB gz, from 13.2 MB / 2.8 MB. load:plant: light 2.5 MB, whole 6.5 MB;
  all 55 figures identical to the whole reply when merged.
- Tests: `apps/server/test/analytics-figures-parts.test.ts` (parts merge to the whole reply, tags, 422),
  `packages/shared/src/figures-parts.test.ts`. e2e stubs now match `FIGURES_READ` (`apps/web/e2e/figures-route.ts`).
- Unverified: e2e and gallery suites (CI); phone Lighthouse on Today after this (next step in the speed thread).

## Next

- Speed thread: re-run phone Lighthouse for Today and Breakdowns (target 80+) once this is merged; per-page p99 check on
  Cosmos 22 Dec 11:30 IST.
