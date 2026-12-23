# 0321 — A month axis runs from the first month with data, and names part months

Date: 23 Dec 2026 · Thread "Fix everything in Bhaven's review notes". Nimish, 23 Dec: "shouldn't this graph self adjust in axis based on available data; this looks so stupid with all those empty months".

## Context

The engine prints its trend charts over every month from January of the first recorded year (the old software's layout, pinned by its answer keys). On a plant whose records start in December, the Breakdown explorer's MTTR and MTBF chart drew eleven empty months before its line. The annual report counted those months as 0. The first recorded month also counts its whole hours while its records start part way in, so MTBF jumped to about 1,100 there against 300 to 700 elsewhere. The current month is not over. And "Show the numbers" sat far under the chart as a line of plain text.

## Decision

1. The chart kit fits a month axis (every category a month label) for line, bar and mixed charts, in one place (`ui/chart/chart-months.ts`). The canvas (`useChart`) and the numbers table (`tableView`) read the same result.
2. Months with no value in any series are dropped at both ends. A gap in the middle stays, and a zero is a value.
3. When the plant's first record day is known, months before it are dropped even where a chart counts them as 0.
4. The first recorded month reads `Dec 25 (part)` when the records start after its first day. The run's own month reads `Dec 26 (so far)` unless the run date is that month's last day. The old tool's `Dec*` is left as it is.
5. The engine run carries `firstDay`, the plant day of its first report, ticket or task up to the run date. The figures reply passes it on (optional; a kept run from before has none). The analytics frame gives the charts `{ asOf, firstDay, year }` through `MonthDaysContext`. A chart outside the frame is only trimmed, not marked.
6. Tables, answer keys and the engine's own chart labels are unchanged, so the "as in the old software" pages still match Bhaven's numbers.
7. "Show the numbers" is the kit's small ghost button, close under the chart.

## Consequences

- Every month chart on a screen starts at the first month with data: the Breakdown explorer, the monthly and annual reports, the Forecast Lab and the dashboards.
- The report PDFs draw their charts on the server and are not changed here.
- Tests: `ui/chart/chart-months.test.ts`, `screens/v2/month-days.test.ts`, `packages/domain/test/first-record-day.test.ts`.
