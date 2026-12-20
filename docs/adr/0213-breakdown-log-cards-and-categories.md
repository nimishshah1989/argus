# 0213 — The Breakdown log opens on the old three cards and keeps each machine category apart

Date: 20 Dec 2026 · Thread "Rebuild the Desk per Bhaven's review" (batch 7). Bhaven's review notes (19 Dec), rows 52
and 57.

## Decision

1. **Row 52, three cards.** The log's four pulse tiles (last day and last 7 days against the plant's normal) give way to
   the old dashboard's three: **Total breakdowns** (planned work out, NO DT entries in), **Total downtime** (a NO DT
   entry counts none) and **Breakdown hours with no downtime** (the hours NO DT entries recorded). Below them the
   last 30 days chart, then the table. The engine sends each row's recorded hours and NO DT flag beside the row
   (`extra.rows[].recordedHours`, `noDt`), since the printed row shows NO DT hours as a dash. The four tiles go to
   Park for later (the review thread's page), their code kept.
2. **Row 57, categories kept apart.** A **Machine category** choice at the top of the log: CNC (the production log
   as before, every analysis unchanged) or one of the plant's other groups. The other groups are the app's own
   breakdowns on machines outside the production log (Bhavin's "Other BD"): each machine's segment (Conventional,
   Process, Utilities, DG...), or for a CNC machine left out of production data (the Robot) its category. The engine
   sends them beside the log (`extra.other`, only when there are any), numbered per group in date order. The cards,
   chart and table follow the choice; nothing is ever mixed, and nothing outside CNC enters an analysis.

## Limits

- Imported history has no other-group rows: Bhavin's "Other BD" sheet is not imported yet.
- A plant whose production log is empty shows the empty state, not its other groups.
