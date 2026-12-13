# Handoff: Breakdown explorer (ADR 0072, #886 ticket 5)

Branch `claude/project-thread-om4cza-t5-breakdown-explorer`, base `claude/project-thread-om4cza`. Wireframe S09 (approved 13-Dec-2026).

## What is built

- `apps/web/src/screens/v2/mttr-mtbf/`: the explorer lives in the S09 folder and replaces what the `mttr-mtbf` screen key serves.
  - `model.ts`: the switch state, pure and unit-tested (`model.test.ts`): measures BD hours, breakdowns, MTTR, MTBF, BD %, PM %; groups category, cell, age band, machine, shift; ranking or by month. `settle`/`choose` keep the pressed switch and move the other to the nearest combination the pages print. `PRESETS` per merged screen; `fromSearch`/`searchFor` keep the switches in the URL (`measure`, `by`, `view`).
  - `explore-data.ts`: reads the chart's data only from printed pages (a3, a1, shift split, breakdown map). Not printed, so not drawn: BD %/PM % by category, age band, machine, shift; breakdowns by month; anything by month for category.
  - `fix.ts`: `fixFirstBreaches` for MTTR and MTBF over cells, categories, age bands and shifts, and for BD % over cells only: year figure ≥ 2× the plant, or the latest month worse than each of the 3 before. Machines are left out on purpose (a machine's average over a few breakdowns is noisy); they are lit in the chart only when a card names them.
  - `explorer.ts`: composes verdict, cards, chart data and the four old models (All the numbers). Every takeaway inside is made neutral (UX-RULES 8a).
  - `ExplorerView.tsx`, `ExploreChart.tsx`, `chart-data.ts`, `AllNumbers.tsx`.
- Routes (`screens/v2/live.tsx`): `a3-mttr-mtbf`, `a1-bd-pm`, `a2-category-cell` and `shift-kpis` all draw the explorer, each with its preset and its old title. They draw in place, not as URL redirects (ADR 0072 decision 4 as briefed); `live-frame.test.ts` asserts each route draws `ExplorerView` with its preset under its old title. Ticket 8 (nav) can turn them into real redirects.
- `shift-kpis/View.tsx`: `SectionView` exported, nothing else changed; All the numbers reuses it.
- `card-models.ts`: the `mttr-mtbf` entry walks the explorer model.
- Coverage: "Breakdown explorer" sections in `docs/design/v2/scope/{mttr-mtbf,shift-kpis,bd-pm,category-cell}.md` and a summary in `docs/design/v2/COVERAGE.md`.

## Plan seed (ADR 0072)

Seed `plan/t5-breakdown-explorer-seed` (Plan-base in the PR body) changed the tests and protected docs the old spec held:
`shift-kpis/insight.test.ts` (breakdown-map line neutral, tag Note), `live-frame.test.ts` (the four routes draw the
explorer with their preset), `packages/domain/package.json` (subpath `@uptimo/domain/fix-first`, as ticket 6),
`docs/design/v2/COVERAGE.md` and `scope/{bd-pm,category-cell}.md` (S07, S08 tables). The build then:

- `shift-kpis/adapter.ts` `mapTakeaway`: neutral, tag Note.
- `mttr-mtbf/fix.ts` imports `@uptimo/domain/fix-first`.
- `live.tsx`: `a3-mttr-mtbf` passes `preset="mttr-mtbf"` explicitly.
- Trend rule on complete months only (Nimish, 13 Dec 2026): `partialMonth(asOf)` names the month the records stop
  in when they stop before its last day; `trendBreach` never takes that month as the latest. With records to 11 Nov,
  the trend card is now 5-10 yrs (MTBF in Oct) instead of Cell 6 (MTTR in Nov). Tests in `explorer.test.ts`.
- Machines stay out of Fix-first peers (Nimish, 13 Dec 2026): a machine's average over a few breakdowns is too
  small a sample.

## Blocked

Nothing.

## Left for PR 892 (insight blocks)

`ExplorerView` takes an `insights` ReactNode drawn after the chart and before All the numbers: the place for `failureModes`, `pmEffect` and `handover` blocks. `responseHours` by shift fits better as a measure: add `'response'` to `MEASURES`, a `shift.response` ranking in `exploreOf`, its words in `v2r.ex.measure.response`. `live.tsx` would pass `insights` in the four routes' `draw`.

## Not verified

- Not looked at in a browser (no screenshot of the gallery `/gallery?view=v2-mttr-mtbf`); only static-markup tests.
- The bar chart's Fix-first lighting uses per-bar `tones` (`danger` / `muted`); not checked visually. No dashed plant line (the chart door has none): the plant figure is in the sub line.
- Gallery has no shift-calendar frozen answer, so its shift group shows only the a3 pages' data and All the numbers has no shift sections there.
- The old `MttrMtbfView`, `BdPmView`, `CategoryCellView`, `ShiftKpisView` stay (tests and gallery views use them); no route draws them any more.

## Coverage for S07 and S08

Now in `docs/design/v2/scope/bd-pm.md` and `category-cell.md` ("Breakdown explorer" sections, from the seed), and
summarised in `docs/design/v2/COVERAGE.md`.
