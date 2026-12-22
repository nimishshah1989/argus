# Handoff: PM fixes from Bhaven's 22 Dec notes (PM2, PM3, PM7, PM9, PM10, PM23)

## Done

- PM2: each PM dates card opens exactly the rows it counts (`?card=`), in place with no reload, scrolls to the list,
  marks it for a moment, and shows the filter with "Show all lists".
- PM3: the Locked list explains what Locked means and that a locked PM can still move.
- PM7: the nightly `pm.generate` schedule is removed (ADR 0096); its queue stays for a run by hand.
- PM9: a ticket opened from PM dates carries `{ from }`, so the Desk ticket's Back returns to the same list.
- PM10: a locked PM with no job moves; the move unlocks it and asks production again. The jobs table says why a job
  cannot move.
- PM23: "Move to date" is "Move to another day".

## Not done / next

- A drag of a plan projection and the daily run on a locked day still raise a PM job until PM8 (ticket number at the
  filed report) lands. 22 old WR jobs from the generator are still open on Cosmos.
- Not eyeballed on Cosmos: the sandbox cannot reach it.
