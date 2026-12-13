# Handoff: Today's fold moves to its question pages (ADR 0078)

Build branch `claude/today-fold-move-1797168000`. Plan seed: `plan/today-fold-move-seed` (COVERAGE.md rows, the existing
Today tests and e2e specs moved to assert each item on its destination), merged into the build branch.

## Done

- `dashboard/moved.ts` `movedModel(facts, t)`: the same builders Today used (`cardSection`, `costliestOf`, `warningOf`,
  the pictures, `machinesTable`) over the same reply, prior reply and machine list. `dashboard/live.ts` `movedFacts`
  reads the prior reply and `/config` with the Dashboard's own queries; a failed prior read leaves the 30-day changes out; a failed machine list leaves out the parts that name machines (failing faster, the pictures, the machines table).
- `dashboard/Parts.tsx`: `Cards`, `Costliest`, `Warning`, `Picture`, `PlantWide`, shared by Today and the three pages.
- Today (`dashboard/adapter.ts`, `View.tsx`): only the `running` group, the inbox and the side cards; no fold.
- Breakdown explorer (`mttr-mtbf`): `ExplorerModel.time`, drawn last in All the numbers (all four routes).
- Machines register: `RegistersModel.plant`, drawn by `PlantWide` at the end of every register's All the numbers.
- Problem Analysis: `ProblemAnalysisModel.costliest` (link left out), after the figures in All the numbers.
- Providers (`register.ts` of each) read `movedFacts`; `card-models.ts` walks the moved cards on their pages.
- New tests: `dashboard/moved-pages.test.ts`.

## Decisions taken in the build

- Machine data keeps all six cards on the register (not only Total machines): the register's own count tiles carry no
  30-day change and a different line, so dropping the five would lose them. Flagged for Nimish.
- `destinations.ts` unchanged: every moved card is an engine figure key and keeps its rows; homes still point to the
  pages that explain each figure.

## Blocked

Nothing. Note: the approved S01 wireframe still draws a closed "All the numbers" (with items Today never built);
ADR 0078 moves Today's fold contents to their questions, so Today no longer has one.

## Next

- Browser e2e (`analytics.spec.ts`, `analytics-dashboard.spec.ts`, `v2-dashboard-live.spec.ts`) were updated
  statically on the seed; they need the DB stack and run only in CI.
- The Machines register does not re-read every 30 s as Today did, so its bubble chart refreshes on navigation only.
