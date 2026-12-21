# 0225 — Today's cards open drill-down pages

Date: 21 Dec 2026 · Thread "Fix everything in Bhaven's review notes". Bhaven's review notes (19 Dec), row 18.
Nimish asked for the whole review to be built (20 Dec) and said yes to plan/ seed branches and merging each green batch.

## Context

Row 18: each Today card should open what the old tool's Dashboard tile opened (`drillEntries`, `drillAvail`,
`drillBdPct`, `drillDaily`, `drillPerMachine`, `drillBdFree`): a page with filters, figures, a chart, grouped tables
and an Excel export. Today's cards opened only "the rows behind" in the drawer, a flat ticket list. Spec:
`/mnt/project-files/bhaven-review/today-drilldowns-spec.md` (project files).

## Decision

- **The engine picks the rows, the face groups them.** Two new engine keys, both `dashboard.*` so they need no new
  screen: `dashboard.drills` (every non-PM row with machine, cell, shift, problem, code, people, minutes and three
  flags, sent as columns; the split by cell; monthly BD % and PM %; the days of the record; every CNC machine's hours)
  and `dashboard.drills-free` (every CNC machine by days since its last breakdown, read on the run date, so in
  `AS_OF_KEYS`). Both are left out of the widget catalogue and the Today cards themselves.
- **Totals equal the card pressed.** Each drill reads its rows and hours exactly as its card does (computers.ts),
  pinned by `today-drills.test.ts`. The split by cell uses the cards' rules (production rows, span hours, plant
  events on the plant line), not A1's, so Fleet availability and Plant BD % match their cards. A cell with no
  production machine shows its downtime and a dash for its shares.
- **One page each, full page.** `/analytics/today/drill/<kind>` for avail, bdpct, bdcount, downtime, daily,
  permachine, nodt, bdfree, inside Today's frame. Both daily-average cards open `daily`. Filters, sort and the BD %
  year live in the address; Today's `?years=` is carried to the page.
- **The card goes to its page.** A Today card with a drill page links there (`link`, which outranks the value's rows
  button). The page's own figures and chart open the rows behind it (`dashboard.drills`, or `dashboard.breakdown-free`).
- **Not built:** the fleet drill (its card is not on Today). Gujarati words follow in the next catalogue sweep.
