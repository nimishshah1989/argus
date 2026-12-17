# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-17 (second PR) · **By:** project thread "Fix slow Uptimo on new server" · **Branch:** claude/project-thread-27ahi0

## Why Uptimo felt slow on the new account, and the fix

- Measured 17 Dec (read-only, from Nimish's Mac, profile uptimo-tf): network ~13 ms, pages/health 0.05–0.3 s, Cosmos m6g.large CPU avg 0.7 %, RDS db.t4g.micro CPU avg 5 % (but ~100 MB free memory, 60 MB swap). Not the network, box or region.
- Slow: `GET /analytics/figures` 16.8 s once (03:21Z) then 0.8–1.6 s, `/analytics/insights` 3.7 s, `/analytics/action-center` 1.1 s (polled each minute). The figures engine (seconds of sync CPU) ran in the API process (`ROLE` unset = all), so every warm-on-write froze every request.
- Fix (this PR): `infra/docker-compose.yml` and the demo compose run `server` with `ROLE=api` and a new `worker` service with `ROLE=worker` (same image/env). `stamp-cache.ts` keeps the Action Center board and insights per data stamp. A worker queues a `figures.warm` on start. `figures.warm` logs one line with `ms`.
- Bug fixed: `engine.freeze` / `engine.run` were scheduled with data `{}` and failed `v: literal(1)` every night since 15 Dec (PR 966). Now `{ v: 1 }`; pg-boss updates the stored schedule on the next worker start.
- PR 1015 live 04:02Z: figures max 16.8 s → 1.0 s, action-center median 1,128 → 170 ms. Residual: first read after a release or write computed in the API (insights 3.8 s).
- Second PR: `answers.ts` — the worker's warm (`warmJob`) keeps the board and default insights (money and plain) in `kpi_snapshot` profile `served_answer` with their stamp; reads serve it (insights even when stale, the board only on an exact stamp). A picked `from` period still computes on demand.
- Known side effect: a chat line written by a background job (worker) no longer pushes live to open chat streams (in-memory, API process); screens get it on their next poll.

## Still open

- ADR for the API/worker split is drafted in project files `perf/adr-draft-api-worker-split.md` (ADRs are plan-only).
- RDS db.t4g.micro has ~100 MB free and swaps; a db.t4g.small costs more (Nimish to decide). It sits in ap-south-1b, the Cosmos box in 1c.
- After deploy: re-measure figures/insights/action-center from the server logs and confirm `engine.freeze` ran at 00:10 UTC.
- The cosmos.3-108-95-203.sslip.io health URL in CLAUDE.md is dead; live: https://cosmos.uptimo.parallaxindia.com/api/v1/health.
