# 0324 — Subtotal lines in a table keep out of its scale

Date: 23 Dec 2026 · Thread "Fix everything in Bhaven's review notes". Follows ADR 0323.

## Context

ADR 0323 put a "Qn total" line after each quarter in the annual "Month by month". The kit table sized its in-cell bars from every row, so a quarter line (about three months' worth) became the largest and every month's bar shrank to about a third. The running share and the half-of-the-loss cut already skip total rows (`TOTAL_ROW`, extended to quarter lines in 0323).

## Decision

1. The kit table (`DataTable`) takes an optional `subtotal(row)`. A subtotal row is drawn where it is, marked `data-subtotal`, shaded and bold. It is left out when the table works out its bar scale, its tints and its marked top rows.
2. `PrintedDataTable` marks the quarter total lines (`QUARTER_LINE`) as subtotals. A subtotal's own bar is capped at full.
3. The table's Excel download keeps the lines, as on the screen and in the PDF.

## Consequences

- Any later table with in-body subtotals passes `subtotal` instead of building its own scale.
