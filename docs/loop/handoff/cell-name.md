# Handoff: one cell name rule (22 Dec 2026)

- Cause: pages wrap a cell's name in "Cell {{cell}}" while plants name cells "Cell A" or "cell1", so rows read "Cell Cell A" (demo check, PM dates).
- Fix: `apps/web/src/screens/v2/cell-name.ts` `bareCell()` drops a leading "Cell" (any case, with a space, dash, colon or none before a digit); every "Cell {{cell}}" wording passes the bare name: PM dates rows and results, machines register, people, Today drill pages, the energy drill.
- Tests: `cell-name.test.ts`; affected screen tests pass (239).
- Not checked: server-made PDFs and Excel sheets that print a cell.
