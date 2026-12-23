# 0322 — Month-by-month tables carry quarter and year averages per month

Date: 23 Dec 2026 · Thread "Fix everything in Bhaven's review notes". Nimish, 23 Dec: "wherever we are showing MOM trends or such, having those quarterly averages, etc., is super helpful … add quarterly averages at all relevant places".

## Context

Only the old software's own tables (A1 BD % and PM % by cell, A3 MTTR and MTBF) print quarters ("Q1 Avg", a plain average of the months). Every other month-by-month table stops at the twelfth month or a Total. The engine's tables are pinned by the old software's answer keys, so the engine cannot add columns to them.

## Decision

1. The kit adds the columns when it prints an engine table (`ui/v2/domain/quarters.ts`, used by `PrintedDataTable`), so every page and its Excel download get the same columns, and the engine and its answer keys stay as they are.
2. A table takes them when at least three of its columns are months. These tables are left as they are: one whose title or heading names a rate or an average (%, MTTR, MTBF, availability, average, share, per machine); one that counts a stock (machines added, the register); and one that already prints its own quarters.
3. After the table's own columns come one column per calendar quarter and one for the whole read: "Q1 avg/month" … "Year avg/month" ("Q1 25 avg/month" and "Period avg/month" across years). Each is the average per month of the months it covers. They sit in their own shaded band, with a rule before the first and heavier type.
4. Which months count: from the month of the plant's first record to the run's own month (`MonthDaysContext`, ADR 0321). A month the engine prints as "no records" is left out. A dash is a month with records and none of the thing, so it counts as a zero. A table with no run days gets no quarters.
5. The run's quarter and the year, when not over, read "(so far)".
6. The table's note says the method in one sentence.

## Consequences

- Rate tables get no quarters from the kit: a rate averaged over months is not the quarter's rate, and the screen has only the printed months. A quarter rate (MTTR, MTBF, BD % from the quarter's own totals) needs the engine to send the quarter's totals. That is a follow-up, as are the report PDFs and the annual report's month rows.
- The old-software tables keep their plain "Q1 Avg".
