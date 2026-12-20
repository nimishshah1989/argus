# 0214 — Edit opens a breakdown's report in the old form; a name taken off is marked, not deleted

Date: 20 Dec 2026 · Thread "Rebuild the Desk per Bhaven's review" (batch 7). Bhaven's review notes (19 Dec), row 56.

## Decision

1. **Edit on the ticket.** A ticket that has a breakdown report shows **Edit** to a login that may correct tickets
   (`tickets.correct`, the admin). It opens `/desk/<id>/edit`, a full page with the old platform's form (the same
   form as "+ Add breakdown", ADR 0212) filled in from the report.
2. **What it changes:** the report's date, shift, problem, observed by, corrective action, done by, supported by,
   downtime, response and repair minutes, maintenance code, breakdown category and spare. One request,
   `PUT /api/v1/tickets/:id/report`, one transaction: the newest report of the ticket is updated, the audit trail
   keeps every old and new value with who and why (a reason is optional; blank reads "Edited from the breakdown
   form"), and the figures are recomputed. The machine and the ticket's own times stay with Admin > Correct (they
   move the ticket's history, which has its own rules).
3. **A name taken off is marked, not deleted.** History cannot be lost (migration 0009 took DELETE away), so
   migration 0100 adds `breakdown_report_person.removed_at`. Taking a name off sets it; putting the name back clears
   it; every read of a report's people leaves marked rows out.
4. A ticket closed without a report has nothing to edit: Edit is not shown, and the route answers 404.

## Not built here

Editing the ticket's machine or times from this form, and photos (row 83).
