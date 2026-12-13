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
- Coverage: new sections in `docs/design/v2/scope/{mttr-mtbf,bd-pm,category-cell,shift-kpis}.md`.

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
