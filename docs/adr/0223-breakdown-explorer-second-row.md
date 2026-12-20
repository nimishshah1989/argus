# 0223 — The Breakdown explorer's second row

Date: 20 Dec 2026 · Thread "Fix everything in Bhaven's review notes". Bhaven's review notes (19 Dec), rows 59–65.
Nimish asked for the whole review to be built (20 Dec) and said yes to plan/ seed branches and merging each green batch.

## Context

Row 59: pressing Breakdown explorer opens a sub menu right below it, holding the old tool's analytics in this order:
BD % and PM split, Category analysis, Cell analysis, MTTR and MTBF, Age analysis, Bottleneck analysis, Forecast Lab,
Money Matters, OEM analytics (Compare machines stays in the Breakdowns row, row 87). Rows 60–65 say each item is the
old page copied. The explorer (ADR 0072) already merges a1, a2, a3 and the shift KPIs into one page whose "All the
numbers" fold holds every table and chart of those pages. Age, OEM and Risk next sat in the Machines row (Risk next
and OEM parked by row 37); Money and Forecast sat in the Reports row (ADR 0078).

## Decision

- **A second row, not a new section.** A tab may carry `under: <tab address>`; such tabs draw as a second segmented
  row ("Pages in Breakdown explorer") inside the same sticky tab bar, only while their parent tab is pressed. An item
  marks its parent tab in the first row. The section, rail and search treat items as ordinary pages of Breakdowns.
- **Nine items, existing routes.** Each item opens the route that page already has (a1, a2 with `part=category|cell`,
  a3, a8-age, a9 bottleneck, forecast-lab, /analytics/cost, oem-analytics). Age, OEM, Bottleneck (Risk next), Money and
  Forecast leave the Machines and Reports rows and now belong to Breakdowns (rail marks Breakdowns on them).
- **The old page, open, on top.** On a1, a2 and a3 the explorer draws the old page's part of "All the numbers" open
  above its own layers, named "<item>, as in the old software". a2 splits into Category and Cell by title; a3 has four
  views (By category, By cell, By age, By machine) by `table=`. A table no view claims shows in every view, so nothing is
  dropped. "All the numbers" below stays whole.
- **Shift KPIs.** Not one of the nine. Its route still opens under the explorer tab (no second row there) and Park for later
  lists it. OEM and Risk next leave Park: they have a home again.
- **Search.** A page whose item and old screen name read the same is listed once.

- **Excel (row 66).** The old tool let every table be exported (visible rows, plus an Info sheet) and gave OEM, Money
  Matters, Forecast Lab, Bottleneck and Problems their own workbook. Here every engine-printed table carries its own
  Download Excel (header and every row, numbers at full precision); Age and OEM get a page download (OEM: all its tables
  in one workbook). Bottleneck, Forecast Lab and Problems already had theirs. Column-by-column checks against the
  old files on the same data are still to do.

## Not decided here

- Final order of the items and Forecast Lab's position (rows 59, 65 say open).
