# Handoff: Breakdown explorer (ADR 0069, #886 ticket 5)

Branch `claude/project-thread-om4cza-t5-breakdown-explorer`, base `claude/project-thread-om4cza`. Wireframe S09 (approved 13-Dec-2026).

## What is built

- `apps/web/src/screens/v2/mttr-mtbf/`: the explorer lives in the S09 folder and replaces what the `mttr-mtbf` screen key serves.
  - `model.ts`: the switch state, pure and unit-tested (`model.test.ts`): measures BD hours, breakdowns, MTTR, MTBF, BD %, PM %; groups category, cell, age band, machine, shift; ranking or by month. `settle`/`choose` keep the pressed switch and move the other to the nearest combination the pages print. `PRESETS` per merged screen; `fromSearch`/`searchFor` keep the switches in the URL (`measure`, `by`, `view`).
  - `explore-data.ts`: reads the chart's data only from printed pages (a3, a1, shift split, breakdown map). Not printed, so not drawn: BD %/PM % by category, age band, machine, shift; breakdowns by month; anything by month for category.
  - `fix.ts`: `fixFirstBreaches` over cells, categories, age bands and shifts for MTTR, MTBF and BD %: year figure ≥ 2× the plant, or the latest month worse than each of the 3 before. Machines are left out on purpose (a machine's average over a few breakdowns is noisy); they are lit in the chart only when a card names them.
  - `explorer.ts`: composes verdict, cards, chart data and the four old models (All the numbers). Every takeaway inside is made neutral (UX-RULES 8a).
  - `ExplorerView.tsx`, `ExploreChart.tsx`, `chart-data.ts`, `AllNumbers.tsx`.
- Routes (`screens/v2/live.tsx`): `a3-mttr-mtbf`, `a1-bd-pm`, `a2-category-cell` and `shift-kpis` all draw the explorer, each with its preset and its old title. They are not URL redirects: `live-frame.test.ts` pins each route's own `ModelPage` and title, so a `<Navigate>` would break an existing test. Ticket 8 (nav) can turn them into real redirects.
- `shift-kpis/View.tsx`: `SectionView` exported, nothing else changed; All the numbers reuses it.
- `card-models.ts`: the `mttr-mtbf` entry walks the explorer model.
- Coverage: new sections in `docs/design/v2/scope/{mttr-mtbf,shift-kpis}.md`; S07 and S08 rows at the end of this file.

## Blocked

1. **Shift KPIs breakdown-map line still says `risk` in its adapter.** `shift-kpis/insight.test.ts` ("opens the breakdown map with the half-the-hours line, as a risk") asserts `tone: 'risk'`. Changing `mapTakeaway` would mean editing an existing test, which only a plan ticket may do. In the explorer the line is shown neutral (the explorer neutralises every takeaway under All the numbers), so on screen the rule is met. Plan: change that test to `neutral` and `mapTakeaway` to `tone: 'neutral'`.
2. **`fixFirstBreaches` is not in `@uptimo/domain`'s public API.** `packages/domain/test/registry.test.ts` D2 pins the export list. `fix.ts` imports it by path (`packages/domain/src/analytics/fix-first.js`). Plan: add it to `analytics/index.ts` and the D2 list, then switch the import to `@uptimo/domain`.

## Left for PR 892 (insight blocks)

`ExplorerView` takes an `insights` ReactNode drawn after the chart and before All the numbers: the place for `failureModes`, `pmEffect` and `handover` blocks. `responseHours` by shift fits better as a measure: add `'response'` to `MEASURES`, a `shift.response` ranking in `exploreOf`, its words in `v2r.ex.measure.response`. `live.tsx` would pass `insights` in the four routes' `draw`.

## Not verified

- Not looked at in a browser (no screenshot of the gallery `/gallery?view=v2-mttr-mtbf`); only static-markup tests.
- The bar chart's Fix-first lighting uses per-bar `tones` (`danger` / `muted`); not checked visually. No dashed plant line (the chart door has none): the plant figure is in the sub line.
- Gallery has no shift-calendar frozen answer, so its shift group shows only the a3 pages' data and All the numbers has no shift sections there.
- The old `MttrMtbfView`, `BdPmView`, `CategoryCellView`, `ShiftKpisView` stay (tests and gallery views use them); no route draws them any more.

## Coverage for S07 and S08 (the scope files are plan-only on a build branch)

loop-guard refuses `docs/design/v2/scope/bd-pm.md` and `category-cell.md` on a build branch (their screens' `.tsx` did not change). Their rows live here and in the PR body; a plan ticket can copy them into the scope files.

### S07 BD % and PM split

`/analytics/breakdowns?screen=a1-bd-pm` now draws the Breakdown explorer (S09) under this title, opened on BD % by cell. Everything below sits in All the numbers › BD % and PM split, closed. Nothing is dropped.

| Item                                                                                       | Source              | v2      | Where in v2                                                                                                                                            |
| ------------------------------------------------------------------------------------------ | ------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Answer: BD and PM hours, fleet availability; the cell that loses the most                  | `bdPmModel` verdict | moved   | All the numbers › BD % and PM split, its answer lines                                                                                                  |
| Six figures with yardsticks                                                                | page KPIs           | moved   | All the numbers › BD % and PM split, figure tiles                                                                                                      |
| Two charts: BD % and PM % by cell; BD and PM hours by month                                | page charts         | moved   | All the numbers › BD % and PM split › Charts, each with Show the numbers                                                                               |
| By Cell — Detail; Month-on-Month BD % and PM % (two tables); BD hours and PM hours by cell | page tables         | moved   | one closed fold per table with its line; BD % and PM % by cell are also the chart's ranking and by-month grid; BD hours by cell by month is a grid too |
| Each table's opening line                                                                  | `takeawaysOf`       | changed | the same line, always in the neutral tone (UX-RULES 8a and rule 60 as amended): alarms live only in Fix first                                          |
| "See the rows"                                                                             | `seeRowsFor`        | same    | the section's action inside All the numbers                                                                                                            |
| BD % per cell against the plant                                                            | By Cell — Detail    | better  | a Fix-first card when a cell is 2× the plant's BD % or worse than its last 3 months                                                                    |

### S08 Category and cell

`/analytics/breakdowns?screen=a2-category-cell` now draws the Breakdown explorer (S09) under this title, opened on BD hours by category. Everything below sits in All the numbers › Category and cell, closed. Nothing is dropped.

| Item                                                                           | Source                | v2    | Where in v2                                                                                                                                     |
| ------------------------------------------------------------------------------ | --------------------- | ----- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Answer: the category and the cell with the most hours; the most per machine    | `categoryCellModel`   | moved | All the numbers › Category and cell, its answer lines                                                                                           |
| Eight charts (hours and breakdowns by category and cell, averages per machine) | page charts           | moved | All the numbers › Category and cell › Charts, each with Show the numbers; hours and breakdowns by category and cell are also the switched chart |
| By Category — Detail, By Cell — Detail                                         | page tables           | moved | one closed fold per table                                                                                                                       |
| Machine-Level Detail (one table with the Category column)                      | merged machine tables | moved | one closed fold; machines ranked by hours or breakdowns in the chart (group Machine)                                                            |
| "See the rows"                                                                 | `seeRowsFor`          | same  | the section's action inside All the numbers                                                                                                     |
