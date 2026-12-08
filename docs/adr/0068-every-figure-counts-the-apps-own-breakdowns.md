# 0068 — Every figure counts the app's own breakdowns

Date: 8 Dec 2026 · Decided by: Nimish ("fix the dashboard live breakdowns", 8 Dec), before plant testing starts. It finishes what ADR 0064 started for A1.

## Context

- ADR 0064 made A1 count breakdowns closed in the app (`breakdownLog`). Every other figure still counted history rows only (`isHistory`): Dashboard counts and charts, A2, A3, A8 age, A10's window, the machine page, the Breakdown Log, Compare, and the data checklist. A breakdown raised and closed in the app moved none of them.
- In the answer key, every history row is on a production CNC machine. The 7 live rows the fixture already holds are on Conventional and Utility machines: Bhavin's "Other BD" sheet, which no log figure counts.

## Decision

1. **One counted log, `countedLog` (`packages/domain/src/analytics/rows.ts`):** `breakdownLog` (history, plus live reports less a live duplicate of a history row) with a live report kept only when its machine is a production machine (`isProduction`: CNC, not excluded). Every history row stays. Every figure that read `isHistory` reads this instead (`countedLog` / `countedIds`).
2. **Log numbers:** a live row's Sr No continues after the highest number already taken (`countedLogNumbers`), in date order, and the engine writes it before any cut (`numbered`), as for history rows. An imported Sr No is never reused.
3. **Both logs, once:** the Dashboard figures that read every machine's rows (downtime, PM hours, availability) read `breakdownLog`, so a live duplicate of a history row counts once.
4. **Unchanged:** the Shift KPIs comparison. Its standard column already counts live closes (`failureEvents`, deduplicated). Its platform column stays history only, by its own spec (ticket 48, `shift-kpis.test.ts`: "the live close moves the standard column and not the platform's").

## Consequences

- Proof, in #880 (the code that carries this decision): `packages/domain/test/live-breakdowns-count.test.ts` turns the key's 59 `bd_live_` rows into live tickets and runs all 50 figures. Each reads exactly what it reads with them as history (on `main` before this, 15 differed), except the Shift KPIs comparison (item 4). A breakdown raised today on a CNC machine adds one to the Dashboard and takes the next log number. Every answer-key test passes unedited.
- A breakdown counts once its report is written, at close. An open ticket shows in "the plant right now" and the floor, not in the counts.
- A breakdown raised in the app on a non-production machine (Conventional, Utility, DG, the robot) is in no log figure, as in Bhavin's platform. Its downtime still counts where the Dashboard reads both logs (total downtime, PM hours, fleet availability), as before.
- Once the app holds live breakdowns, the Shift KPIs platform column no longer equals A1's and A3's printed cells (it did when both read history only). Whether it should follow them is Nimish's call; the spec says it should not move.
- Those both-log figures (total downtime, PM hours, average breakdown hours, plant BD %, fleet availability) read `breakdownLog`, so a live report equal to a history row counts once there too (on `main` it counted twice). Two history rows of one breakdown still count twice: on staging the BD-0041/0042 pair (ADR 0064), a data decision.

## Cost if wrong

Make `countedLog` return `sourcedReports(data).filter(isHistory)`: every figure goes back to history only, A1 included.
