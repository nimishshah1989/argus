# ADR 0246: The 400-line file cap blocks in CI

- **Status:** accepted (Nimish asked on 21 Dec 2026 for every readiness-scorecard step to be worked; this narrows
  ADR 0038 for one check only)

## Context

`tools/check-size.ts` refuses a source file over 400 lines unless its first lines say `lean-allow:`. It runs only
inside `pnpm audit:lean`, which ADR 0038 made warn-only. Nothing stopped files growing past the cap, and on 21 Dec
fourteen files were over it.

## Decision

1. The static CI job runs `pnpm size` as its own blocking step. The rest of `audit:lean` (dependencies, shortcuts,
   boundaries in that bundle) stays warn-only as ADR 0038 decided.
2. The thirteen files over the cap were split by moving whole functions or tables into a sibling file. No behaviour
   changed; each original file re-exports or imports what moved, so no caller changed. `apps/web/src/api.ts` was split
   separately (PR 1053).
3. A file that truly has to be long keeps the existing way out: `lean-allow: <reason>` in its first five lines,
   which a reviewer sees in the diff.

## Consequences

- A PR that pushes any source file past 400 lines fails CI until the file is split or carries `lean-allow:`.
- Undo: drop the `pnpm size` step from `.github/workflows/ci.yml`.

## Addendum, 21 Dec: CI on 2-core runners

The repo went private on 21 Dec, so GitHub's standard runners have 2 cores instead of 4. Playwright then ran
one worker per browser shard and every shard hit its 600 s limit with all tests passing. Rather than add shards
(each one repeats a 2 to 3 minute install and database start, which a private repo pays for by the minute), the
browser shards keep 1 worker with a 1200 s limit (2 workers on 2 cores made the analytics drills miss their 10 s
waits), and the job caps rise to fit: static 12, api 20,
browser 25 minutes; gallery stays at 15 (it took 9, and tools/ci-gallery.test.ts pins it). Caps cost nothing unless a job hangs. The static job also gets a 4 GB Node heap: `tsc` over the whole
repo ran out of the default heap once on the smaller runner.
