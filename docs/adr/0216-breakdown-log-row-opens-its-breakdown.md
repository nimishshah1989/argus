# 0216 — The Breakdown log's table as the old one: a row opens its breakdown

Date: 20 Dec 2026 · Thread "Rebuild the Desk per Bhaven's review" (batch 7). Bhaven's review notes (19 Dec), row 53.

## What the old log had, and where each part is now

| Old Breakdown Log (Bhavin's tool v10.5.6)                                                | Now                                                                                                 |
| ---------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Columns: Sr No, Ticket No., Date, Shift, Machine, Problem, Done By, Downtime (Hrs), Code | the same nine columns, same order (kept)                                                            |
| Search; filters Machine, Code, Team member, Month                                        | search and the same filters, plus Date and Shift (kept, nothing removed)                            |
| Sections as tabs (CNC, Conventional, Utility, DG...)                                     | Machine category choice (row 57, ADR 0213)                                                          |
| A row (or its eye button) opens the breakdown                                            | **a row opens its breakdown's ticket** (this ADR); a workbook line with no ticket opens its machine |
| Edit in the breakdown view                                                               | Edit on the ticket, admin (row 56, ADR 0214)                                                        |
| + Log Breakdown                                                                          | + Add breakdown (row 58, ADR 0212)                                                                  |
| Newest first, scrolling list                                                             | newest first; the table scrolls (row 33)                                                            |

## Not built here

- **Delete** a breakdown: history cannot be lost (migration 0009). A live ticket is cancelled on the Desk; a closed
  one is corrected by the admin.
- **Import from PDF** of paper breakdown reports, the **Support requests** tab and **Back to support request**: these
  need their own decision; they go to Nimish with the review's open items.
