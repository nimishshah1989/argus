# 0204 — Manpower shows the old page, open; a person's work flow

Date: 20 Dec 2026 · Thread "Rebuild the Desk per Bhaven's review" (Team rows taken over from the review thread).
Bhaven's review notes (19 Dec), rows 72 and 70. Nimish asked for the whole review to be built (20 Dec 13:45Z) and said yes to
plan/ seed branches and merging each batch once green (13:57Z).

## Decision

1. **The old page leads.** Team > Manpower draws, under its verdict, the old page a4 open and in its order: Total
   Breakdowns, Total BD Hours, Team Members Tracked; Breakdowns handled (done by); the Manpower table; PM month on month
   by team member; Specialization; # breakdowns and BD hours month on month. It is no longer folded in "All the numbers"
   (ADR 0072 layer 4 for this page only).
2. **Nothing goes.** Fix first and the switch chart (ADR 0072) stay, below the old page. The figures and their
   calculations were already the old page's (`a4-manpower`, checked against Bhavin's tool): Done = named in Done By,
   Supported = named in Supported By, Avg MTTR = done hours ÷ done count, % of total = done ÷ all breakdowns.
3. **Old data.** Cosmos's breakdowns were imported at cutover, so the page reads them already; no second merge is built
   here. Whether every name in the old team list maps to a person in Argus was not re-checked in this change.

4. **A person's own work flow (row 70).** A person's page (the drawer every person name opens, the Manpower table's
   names included) has "Their work flow", which opens Team > Work flow narrowed to them (`?person=<id>`): their hours
   by day (the Who was engaged row), their day timeline, and their row of Who fixes what, with "Whole team" back. It
   reads the same `GET /analytics/work-flow` reply; nothing new is stored or computed on the server.

## Not built here

- Specialization "By Fault Code" still says "Not computed yet": the engine's page equals the answer key from Bhavin's
  tool, and adding the code table changes that key. A later change.
- The old PM matrix's hover list (which machines and dates behind a month cell).
- Row 70's second half, each person's work on one breakdown in the Breakdown log ticket view: its layout is to be
  confirmed (the review parks it), so it waits.
