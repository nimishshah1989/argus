# Handoff: Team (S10) and the Machines register (S03) as issues-first pages (ADR 0069, #886 ticket 7)

## Done

- **Team** (`apps/web/src/screens/v2/manpower/`): verdict (unchanged) → Fix first (`FixFirst` kit, fed by
  `fixFirstBreaches`, peers only: slow repairs on `Avg MTTR` against the team's 3060.1 h ÷ 1279; few hands on breakdowns
  done against 1279 ÷ 14 a person; hidden load on supported hours against the table's average a person) → one bar chart
  with four switches (breakdowns done, hours supporting, average repair time, PM jobs; people at ≥2× the team lit, the
  rest grey) → "All the numbers" (closed) with the three figures, the engine's chart and all six tables, their lines and
  the Specialization toggle. Logic in `manpower/fix.ts`.
- **Machines register** (`apps/web/src/screens/v2/machines-register/`): verdict gains "21 of the 125 measured lose at
  least twice the fleet's average breakdown hours" → Fix first (most hours lost: the top five chips of the machines ≥2×
  the fleet's average BD hours; old and losing hours: those of them also ≥2× the fleet's average age) → "Machines, worst
  first" table (the wireframe's layer 3; S03 has no chart) → "All the numbers" (closed) with the cards, splits, lists and
  the Excel download. Per-machine BD hours come from the `a8-age` figure's scatter, which the same `GET /analytics/figures`
  reply carries. A register the reply did not measure (all but CNC in the answer key) shows no Fix-first layer and no
  green line: nothing was compared, so nothing is claimed. Logic in `machines-register/fix.ts`.
- Shared seam `apps/web/src/screens/v2/fix-signals.ts`: `FixSignal` (a card plus `weight` in hours, `breach`, and an
  action that opens a drawer entity), `rankSignals` (three heaviest), `cardsAt` (href on the page in view).
- Words: `packages/shared/src/i18n/analytics-v2-team-machines.{en,gu}.ts` (`v2fx.*`, Gujarati blank as elsewhere).
- Coverage: a new "ADR 0069 issues-first page" section in `docs/design/v2/scope/manpower.md` and
  `docs/design/v2/scope/machines-register.md`, plus the summary table in the PR body. `docs/design/v2/COVERAGE.md` is
  protected for build branches (loop-guard refused it), so its summary rows must be added on a plan branch:
  S03 and S10, each "cards, splits, lists, tables → moved to All the numbers; verdict → same; Fix first and the
  chart or worst-first list → better".

## The seam for PR #892 (`reliabilityAdvice`, `pmDrift`)

The Machines register's Fix-first input is `RegisterPageModel.fix.signals: FixSignal[]`, a plain list built in
`registerFix` (`machines-register/fix.ts`): `[hoursSignal(...), oldSignal(...)].filter(...)`. When #892 lands, write one
function per insight block that turns its rows for the page's machines into `FixSignal`s (weight in hours a month, `breach`
`'trend'` or `'peers'`, action opening the machine), and append them to that array. `rankSignals` keeps the three heaviest,
so nothing in the View changes. Rows: add columns to `worstTable` in the same file (it is built from the page's measured
machines, one row per machine), or a second table in "All the numbers".

## Not done / must be decided

- Team verdict line keeps v1's sentence ("Person 11 handled the most breakdowns…"): the unit test
  `manpower.test.ts` pins headline and Why exactly, so the breach count is in the Fix-first sub line instead. The
  wireframe's verdict ("1,279 breakdowns handled by 14 people. 3 people did 490 of them…") needs a plan-side test change.
- The wireframe's "Records incomplete: 2 machines have no controller recorded" card is not built: it is not a breach
  under decision 6 (no trend, no peer), and decision 7 sends data-cleaning to the Data checklist.
- "Broken down now", "hours this month" and "breakdowns, 90 days" (S03 wireframe) are not in the reply the register
  reads; the worst-first table uses BD hours on record (the age figure's period) and the register's Age.
- Machines layers 1–3 measure 1.73 screens at 1440×900 (the worst-first table shows 10 rows; the wireframe shows 5).
  Team measures 1.41 screens in all.
- Trend breaches for Team (the month-on-month tables) are not used: the current month is partial (11 days on the answer key).

## Blocked (tests that encode the old layout; not changed)

These e2e specs expect tables, figures or chips visible without opening "All the numbers", which ADR 0069 closes:

- `apps/web/e2e/gallery/v2-manpower.spec.ts`: three figure regions visible, one `[data-chart-state]` (now two: the
  explore chart and the engine's chart in the closed section), "Specialization" visible, a person chip in "Manpower
  Table", the Vendor chip, the Specialization toggle.
- `apps/web/e2e/gallery/v2-machines.spec.ts`: "Machines on this register" `1–10 of 16` on Conventional; on registers
  with no Fix-first layer (all but CNC) the first machine chip is inside the closed section.
- Likely also `apps/web/e2e/gallery/analytics-manpower-whywhy-pages.spec.ts` and `apps/web/e2e/analytics-manpower.spec.ts`
  (figures, chart and tables "up"). Not run here.

A plan ticket should update these to open "All the numbers" first (ADR 0069 Consequences).
