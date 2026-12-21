# ADR 0262: The figures read in parts

- **Status:** accepted (21 Dec 2026, thread "Make every page load under a second"; Nimish 21 Dec: design calls are ours, take the best one)

## Context

`GET /analytics/figures` sent every figure the engine computes to every analytics screen. On a five-year plant the reply
is 13.2 MB raw (2.8 MB gzipped); on Cosmos about 6.6 MB. Today reads it twice (today, and the day its changes are
against). Two things made it big:

- Three page figures only their own screen draws: Problem Analysis (`a10-problems`, 38%), the Data checklist
  (`data-checklist`, 21%) and the Breakdown log (`breakdown-log`, 13%).
- The same list of counted ids repeated under a dozen figures (every breakdown's id under each Today figure): about a
  quarter of the reply.

A phone parses and holds all of it before Today draws, which held Today's phone Lighthouse score under 80.

## Decision

The read takes `?part=`:

- `light`: every figure except the three heavy ones, each list of ids sent once (`idSets`; a figure's `drill.set`
  names its list), and `checklistCount`, the records-to-fix count the header shows on every screen.
- `a10-problems`, `data-checklist` or `breakdown-log`: that one figure (ids packed the same way).
- `meta`: no figure, only the reply's dates and `checklistCount`: what the shell around every screen shows (the
  header's count, the year picker) and watches for a new run.
- No part: the whole reply, unchanged, so a browser still running the older app reads what it always read.

Each part is its own cached text and has its own tag. The web app reads `light` for every screen and the day before;
a screen that draws a heavy figure names it (`liveReply(client, ['a10-problems'])`) and the two are merged in the
browser into the reply the screen always had. Lists of ids are put back in place as the reply is read
(`unpackIds`), so no screen code changed its reading. Custom dashboards add the Data checklist (a card may draw it)
and their own-years cards read the whole reply. The Breakdown log draws only its own figure, so it reads that part
alone (`{ light: false }`); its Excel sheet is built when the button is pressed, not on every draw. The heavy list lives in `@uptimo/shared/figures-parts`.

## Consequences

- Five-year bench plant: light part 1.28 MB raw / 368 KB gzipped, from 13.2 MB / 2.8 MB. Today reads two light parts.
- A new screen that draws a heavy figure must name it, or it reads "not computed". A new figure that grows large
  should join the heavy list.
- e2e stubs answer every part with the whole reply (`apps/web/e2e/figures-route.ts`); a mock that matched the bare
  path no longer saw `?part=` reads.
- An old `?drill=` link on a heavy screen reads that screen's heavy figure too, so it still matches the screen's own figure.
