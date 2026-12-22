# 0228 — The default figures read is this year, once a plant has a data-from date

Date: 22 Dec 2026 · Thread "Fix everything in Bhaven's review notes". Bhaven's review notes of 22 Dec, row 17.

## Context

Every analytics page with no year picked shows "This year (trends use every year)". The engine's default read starts
at the plant's data-from date (ADR 0027, ADR 0063). Cosmos set that date to 1 January 2026 at the history load, so the
label and the figures agree until 31 December 2026; from 1 January 2027 the default would read 2026 and 2027 under the
same "This year" label. The demo sets its data-from date to its first day of data (in December 2025), so its default
already reads December 2025 with 2026 (Today: 555 breakdowns against 534 for 2026). The old platform's dashboard
counted every breakdown it held, which was that year's log; the older years were never in it.

## Decision

- When a plant has a data-from date, the default read starts on **1 January of the run's year**, or at the data-from
  date when that is later. The label stays "This year".
- A plant with no data-from date keeps the engine's old behaviour (each figure's own window; pinned by the many-years
  tests). A run that names a span (`?years=`) is untouched. Trends and the figures that learn from history still read
  every year (ADR 0063).

## Consequences

- Cosmos: no headline changes in 2026; on 1 January 2027 the default moves to 2027 (a short first week, as "this year"
  should). Demo: December 2025 leaves the default figures (Today 555 → 534 breakdowns on 22 Dec).
- Early January shows only a few days; picking the previous year from the years box shows the whole of it.

## Annual report (tester, 22 Dec)

- The annual headline summed the month chart, which runs over every recorded year by design (ADR 0064), so it counted
  December 2025 into "2026". It now counts only the report year's months; the chart keeps its year-over-year span.
- The period line reads "1 January to 22 December 2026", and the Reports question reads "How the month and the year
  went" (it heads both the Monthly and the Annual tab).
