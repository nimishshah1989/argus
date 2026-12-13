# Handoff: Problem Analysis issues-first (ADR 0072, #886 ticket 6)

Branch `claude/project-thread-om4cza-t6-problem-analysis`, base `claude/project-thread-om4cza`. Screens: S12-problem-analysis, S16-data-checklist (both in `design/approved.json`; S16 approved 23-Nov-2026).

## Done

- `screens/v2/problem-analysis/View.tsx`: verdict → `FixFirst` → one chart with switches (`Segmented`: Hours = engine bar, Count = Breakdowns column of the groups table, Often or long = engine quadrant) → "Not worth chasing first" line (quick-stops figure) → "All the numbers" (`ShowDetail`, closed: the 4 page tiles, the what-if fold, the quadrant card, Download Excel, every table) → note + link to the Data checklist → source line.
- `fix-first.ts`: `problemFixFirst` feeds `fixFirstBreaches` (imported through a new subpath export `@uptimo/domain/fix-first` in `packages/domain/package.json`; the domain index is pinned by `registry.test.ts` D2, so it is not exported there). Peers = problem groups, value/weight = hours, plant = average group hours. Optional `GroupHistory` (monthly hours per group) gives trend breaches; the engine reply carries no monthly history per group today, so on the 11-Nov plant only peer breaches show (Axis motor 3.8×, Crash 2.4×, Home position 2.3×, matching the wireframe's three lit bars). Card action: Why-Why (`/analytics/breakdowns?screen=a6-why-why`). Repeat offender machines of the group are chips.
- `explore.ts`: `countSpec` / `countRows`. `cleanup.ts`: `ProblemCleanup`, `cleanupOf`, `cleanupFromReply`. `CleanupTables.tsx`: the three cleaning tables, drawn by the Data checklist.
- Data checklist: `model.cleanup?` filled by `register.ts` from the same figures reply (absent when `a10-problems` is not computed); `View.tsx` draws `CleanupSections` after "Records to fix", before "Already trusted". The approved fixture is untouched (its tests pin it, and `screen.frozen` must return it by identity); the gallery view adds the tables from the frozen 11-Nov a10 answer.
- Words: `v2p.pa.fix.*`, `v2p.pa.explore.*`, `v2p.pa.allNumbers|notFirst|moved|movedLink|cleanup.*` in `analytics-v2-problems.en.ts` (Gujarati is `blank(en)` as for the neighbours).
- Coverage: `docs/design/v2/scope/problem-analysis.md` and `data-checklist.md` gained a section each.

## Slot for PR #892 (`dataHealth`)

`screens/v2/data-checklist/View.tsx`, `Body`: a JSX comment right after the KPI `TileSet` and before the failing-check groups marks the spot. Add an optional model field (e.g. `dataHealth?: …`) in `data-checklist/model.ts`, fill it in `register.ts` next to `cleanup` (same pattern: from the reply, only when present), and render it at the comment. Nothing on this branch depends on #892.

## Plan-base seed (ADR 0072 decision 7)

Seed `plan/t6-problem-analysis-seed` (c947861bbd01b7da5e1acaf83f15a63d26068210), merged here: `screen-order.test.ts` now pins Problem Analysis without the cleaning tables and the Data checklist's "Problem groups to tidy" section with their columns; kit `RankedBars` gained an optional per-row `lit` (`ranked-bars-lit.test.ts`); `COVERAGE.md` gained the S12 and S16 rows. On this branch the `CleanupTables` call left Problem Analysis's `Tables`, the last sentence of `v2p.pa.moved` went, and the Hours chart lights the Fix-first groups.

## Blocked

- Nothing.

## Not verified

- No browser look at `/gallery?view=v2-problem-analysis` or `v2-data-checklist` (Playwright browsers cannot be downloaded here); the 1.5-screen target is unmeasured.
- The lit bars' colours (`--color-v2-bad-fill` lit, `--color-v2-mark` for the rest) are tested in CSS text only, not looked at in a browser.
- Possible trivial conflict with #892 in `packages/domain/package.json` (both add a subpath export).
