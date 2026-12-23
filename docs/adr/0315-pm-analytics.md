# ADR 0315: PM analytics reads the PM log: points ticked, average time, time by category

- **Status:** accepted (23 Dec 2026; Bhaven's row PM20; Nimish picked "Approve all four" on the decision card of
  23 Dec 06:33 UTC, which describes this page)

## Context

Bhaven asked for a PM analytics page (22 Dec notes, PM20): machines out of tolerance, how many checkpoints are checked
on each PM, the average time a PM takes, and that average by machine category. PM dates already shows whether PMs were
on time and which breakdowns followed one (ADR 0098); nothing shows how a PM itself went.

## Decision

1. **A third tab under PM**, `/analytics/pm-analytics`, for every role holding `pm.view`. It names no person.
2. **One PM is one filed PM report** by its report day: a PM job filed in the app, or a PM line of the plant's own log
   (code `PM`). A cancelled job is left out; a job reported twice counts once, by its newest report. So the history on
   Cosmos counts, although those PMs had no planned date.
3. **PM time is the machine time the report records** (`downtime_min`), the hours Capacity by size already counts as PM
   hours. When it is zero, the job's hands-on time (`active_min`) stands in. When both are zero the PM has no time:
   it is left out of the average, never read as zero, and the page says how many PMs the average stands on.
4. **Points ticked** is the checklist's total less the points left undone, summed over PMs filed with a checklist. A
   log line has no checklist, so it is left out of the share and reads "No checklist".
5. **Issues first**: the list opens with the least complete PM, and a tile counts the PMs with points left.
6. **No new table or column.** One route, `GET /api/v1/pm/analysis?months=1|3|12`; the tickets module reads the reports.

## Not decided here

- Machines out of tolerance waits for the plant's reading limits (PM18).
- Planned against actual time (PM28) waits for the standard time that PM types bring.
