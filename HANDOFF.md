# HANDOFF

_Overwritten every session._

**Updated:** 30 Dec 2026, phone cards follow-up (design sweep thread).

## This PR: phone cards keep rows on report tables

- After PR 1313 (live c9bbe04), the analytics re-walk found Monthly "Where the time went" (4 tables), Annual "Where the downtime comes from" and the Data checklist Problem groups editor drawn as cards on a phone, with a loose sort strip and a card cut by the fold.
- `asCards` (ui/v2/data-table.tsx) now keeps rows when any column has a measure, a `cut` is given (running share / shaded half-the-total), or `phoneRows` is set. The Problem groups editor sets `phoneRows` (problem-analysis adapter → PrintedTable → DataTable).
- Local 390 px probe: Monthly report tables all rows; Logins, People, Spares, Shifts, Desk and Records to fix stay cards.

## Next

- Tell the analytics thread to re-walk once live; confirm on demo, Cosmos and Resource.
