# Handoff: Team (S10) and the Machines register (S03) as issues-first pages (ADR 0072, #886 ticket 7)

## Done

- **Team** (`apps/web/src/screens/v2/manpower/`): verdict (S10 wireframe wording with the breach counts: "1,279 breakdowns
  handled by 14 people. 1 of them did 197 (15%), and repairs by 3 of them take twice the team’s time or more."; v1's
  answer leads the Why lines) → Fix first (`FixFirst` kit, fed by
  `fixFirstBreaches`, peers only: slow repairs on `Avg MTTR` against the team's 3060.1 h ÷ 1279; few hands on breakdowns
  done against 1279 ÷ 14 a person; hidden load on supported hours against the table's average a person) → one bar chart
  with four switches (breakdowns done, hours supporting, average repair time, PM jobs; people at ≥2× the team lit, the
  rest grey) → "All the numbers" (closed) with the three figures, the engine's chart and all six tables, their lines and
  the Specialization toggle. Logic in `manpower/fix.ts`.
- **Machines register** (`apps/web/src/screens/v2/machines-register/`): verdict gains "21 of the 125 measured lose at
  least twice the fleet's average breakdown hours" → Fix first (most hours lost: the top five chips of the machines ≥2×
  the fleet's average BD hours; old and losing hours: those of them also ≥2× the fleet's average age) → "Machines, worst
  first" table (the wireframe's layer 3; S03 has no chart; the worst 5 first, "Show all N machines" for the rest) → "All the numbers" (closed) with the cards, splits, lists and
  the Excel download. Per-machine BD hours come from the `machine-page` figure's records (`breakdowns.hours`, CNC production machines),
  which the same `GET /analytics/figures` reply carries; the live `a8-age` has bands only (no scatter), so the answer key's scatter is only a fallback. A register the reply did not measure (all but CNC in the answer key) shows no Fix-first layer and no
  green line: nothing was compared, so nothing is claimed. Logic in `machines-register/fix.ts`.
- Shared seam `apps/web/src/screens/v2/fix-signals.ts`: `FixSignal` (a card plus `weight` in hours, `breach`, and an
  action that opens a drawer entity), `rankSignals` (three heaviest), `cardsAt` (href on the page in view).
- Words: `packages/shared/src/i18n/analytics-v2-team-machines.{en,gu}.ts` (`v2fx.*`, Gujarati blank as elsewhere).
- Coverage: a new "ADR 0072 issues-first page" section in `docs/design/v2/scope/manpower.md` and
  `docs/design/v2/scope/machines-register.md`, plus the summary table in the PR body. The summary rows for S03 and S10 are in `docs/design/v2/COVERAGE.md` (added on the plan seed): "cards, splits, lists, tables → moved to All the numbers; verdict → same; Fix first and the chart or worst-first list → better".

## The seam for PR #892 (`reliabilityAdvice`, `pmDrift`)

The Machines register's Fix-first input is `RegisterPageModel.fix.signals: FixSignal[]`, a plain list built in
`registerFix` (`machines-register/fix.ts`): `[hoursSignal(...), oldSignal(...)].filter(...)`. When #892 lands, write one
function per insight block that turns its rows for the page's machines into `FixSignal`s (weight in hours a month, `breach`
`'trend'` or `'peers'`, action opening the machine), and append them to that array. `rankSignals` keeps the three heaviest,
so nothing in the View changes. Rows: add columns to `worstTable` in the same file (it is built from the page's measured
machines, one row per machine), or a second table in "All the numbers".

## Plan seed (ADR 0072)

Seed `plan/t7-team-machines-seed` (`40c95ac767af4e31c11e8e01aac31617c5da3dc8`, merged into this branch; PR body
`Plan-base:`) changed: `manpower.test.ts` (the S10 headline with breach counts; v1's answer under Why), the e2e specs
`e2e/gallery/v2-manpower.spec.ts`, `e2e/gallery/v2-machines.spec.ts`, `e2e/gallery/analytics-manpower-whywhy-pages.spec.ts`,
`e2e/analytics-manpower.spec.ts` (open "All the numbers" first, then the same assertions; plus the verdict, Fix first,
the switch chart, and Machines' five rows and Show all), and the S03/S10 rows in `docs/design/v2/COVERAGE.md`.
The e2e specs are typechecked and linted only: Playwright's browser is missing here (unverified).

## Not done / must be decided

- The wireframe's "Records incomplete: 2 machines have no controller recorded" card is not built: it is not a breach
  under decision 6 (no trend, no peer), and decision 7 sends data-cleaning to the Data checklist.
- "Broken down now", "hours this month" and "breakdowns, 90 days" (S03 wireframe) are not in the reply the register
  reads; the worst-first table uses BD hours on record (the age figure's period) and the register's Age.
- The Team verdict's load clause counts people at twice the team's breakdowns a person (1 in the answer key), where the
  wireframe's mock says "3 people did 490" (a top-3 share, not a breach under decision 6).
- Trend breaches for Team (the month-on-month tables) are not used: the current month is partial (11 days on the answer key).

## Blocked

Nothing. The e2e specs that encoded the old layout were updated on the plan seed above.
