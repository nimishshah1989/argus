# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-13 · **By:** project thread "Verify end-to-end flows before factory trial" · **Branch:** claude/project-thread-99t1vo · Added `apps/web/e2e/trial-journey.spec.ts`; ran every suite on a Linux sandbox (Node 24.24, Docker Postgres 16).

## Results (13 Dec, this branch = main 68dcbf8 + the new spec)

- Vitest (`pnpm test`, Testcontainers): 5,941 pass, 4 fail of 5,947. `load-figures.test.ts` (no `*.localhost` DNS in the sandbox) and the monthly PDF and Why-Why PDF (no Noto fonts) pass once the sandbox has them. Still failing: `report-pdf.test.ts` annual PDF, its title text reads "Annulintennceeport" (letters missing from the bold heading font). Not yet seen on CI's api shards; check there.
- Playwright: chromium 266 pass, 3 fail; phone + Gujarati 229 pass, 2 fail, 5 skipped. Every failure passes alone: `analytics.spec.ts:349` (5 "Show the rows behind Data checklist" buttons once other specs add data; needs `exact: true`), `detail-downtime.spec.ts:7` and `desk-lists.spec.ts:34` (409 "Already reported": machine shared with another spec), `settings-people.spec.ts:21` and `:55` (a just-added person missing from the list; the team chip counts 11, the table shows 10; not traced, could be a real list refresh bug).
- New journey spec passes and was seen to fail when its assertions were broken. With a kept run in place, a closed breakdown reached the figures (Breakdown Log, Dashboard total) after about 23 s, through the warm job, on a near-empty plant.

## Next

- Fix the four order-dependent specs on a plan/ branch (existing tests are plan-only).
- Trace the People list miss and the annual PDF heading.
- Time the close-to-figures lag on staging with five years loaded; the test allows 60 s.
- Still open from 8 Dec: Shift KPIs platform column question; BD-0148/0168/0169 and BD-0011/0023/0161/0165 with Bhavin; duplicates BD-0041/0042 vs BD-91286/91284; `v2-problem-analysis.spec.ts:66` (gallery, 347 px).

## Don't repeat

- CI does not run on push to main and several merges went in with cancelled shards: "green" needs a full PR run. Reserve ADR numbers (next 0069).
