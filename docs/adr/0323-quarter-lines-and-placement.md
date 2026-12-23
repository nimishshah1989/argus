# 0323 — Quarter columns beside their months; quarter total lines in the annual month table

Date: 23 Dec 2026 · Thread "Fix everything in Bhaven's review notes". Follows ADR 0322 (it changes its point 3 and its consequences).

## Context

Checking ADR 0322 on the demo at a 1,470 px window, the quarter columns sat past the right edge: they came after all twelve months and the Total. Its note ("a month with no records is left out; a dash is a zero") read as if it disagreed with the sums. The annual report's "Month by month" had no quarter at all, while its "Quarter by quarter" table, a few rows down, did. The coordinator ruled on 23 Dec: rate tables (A1, A3) keep the plain average, labelled as "average of the months", with no new "Q1 rate" columns; the annual "Month by month", on the screen and in the PDF, gets a quarter line after every third month, from the same totals as "Quarter by quarter".

## Decision

1. Each "Qn avg/month" column sits right after its quarter's last month. The table's own Total and the "Year avg/month" (or "Period avg/month") column come last. Filter chips and the measure keep pointing at the same column after the move.
2. A rule goes on both sides of a quarter column, so each one reads as a break between quarters.
3. The note now says: "A month marked "no records" is left out; a dash means none that month and counts as zero."
4. The old software's own "Q1 Avg" and "Q1 25 Avg" columns (A1, A3) keep their numbers and are relabelled "Q1 avg of the months", which says what they are.
5. The annual "Month by month" gets a "Qn total" line after each quarter's last month ("Q4 total (to date)" for the running quarter). Breakdowns, downtime hours and PM hours are its months added, so a reader can check them by hand. MTTR, BD % and availability are the "Quarter by quarter" row's, worked out from the quarter's own totals, never an average of three monthly rates. "vs prior month" is a dash.
6. One function draws the line for the screen and the PDF: `withQuarterLines` in `packages/shared/src/quarter-rows.ts`. The engine's tables, and the answer keys that pin them, stay unchanged. The page's verdict, its takeaways and its compact "worst months first" view read the months alone.

## Consequences

- The quarter lines are in the annual page and its PDF. The annual Excel download still has the engine's table as it is.
- A test runs the frozen 11 November key and checks that each line equals its months added and the matching "Quarter by quarter" row (`packages/domain/test/annual-quarter-lines.test.ts`).
