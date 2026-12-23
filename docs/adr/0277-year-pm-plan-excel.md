# 0277 — The year's PM plan is an Excel table; dates past the stored ones are projected, not saved

Date: 23 Dec 2026 · Thread "Build the PM workflow end to end". Bhaven's 22 Dec review, rows PM25 and PM26.

## Context

- The PM calendar's Excel held one row per PM of the month on screen. Bhaven asks for the whole year on one row per
  machine, biggest category first, formatted for auditors, with the ISO number on top (PM25).
- At the start of a year the plan goes to the planning department as a tentative schedule, built from each machine's
  frequency (PM26). Cosmos keeps stored dates for part of a year; a machine with none shows only its next due.

## Decision

1. "Year plan (Excel)" on the PM calendar page, for this year or next. One Excel table (styled header, filters, frozen
   header) under the title, the document number and a note: Machine, Category, Job, Tolerance (days), then Planned,
   Due and Status for each PM of the year.
2. It prints the stored dates that are not cancelled, the PM jobs no date holds (done or open), and then
   **Tentative** dates: the plan's frequency counted on from the machine's last live date, or from its plan's next due
   when it has none, from today to 31 December. A tentative date on a Sunday is planned on the Monday.
3. Nothing is saved. A tentative date becomes a real one the way it does today, so production still agrees each one.
   Saving a year of dates at once (PM26's "Plan next year action") would put hundreds of dates in front of production
   to confirm; that waits for Bhaven to say he wants it.
4. `GET /pm/calendar` items gain an optional `intervalDays` on a plan's own next due, so the file can fill the year.
5. The month's "Download Excel" stays as it was.

## Consequences

- The file refuses to be made when the server returns 2,000 dates, its list limit, rather than print part of a year.
- When PM types arrive (PM30/PM31) a machine can have several plans; the row then needs one line per type.
