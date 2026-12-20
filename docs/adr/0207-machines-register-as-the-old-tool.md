# 0207 — The Machines register laid out as the plant's old tool, breakdowns parked

Date: 20 Dec 2026 · Thread "Fix everything in Bhaven's review notes". Bhaven's review notes (19 Dec), rows 25, 29, 32,
37 (which replaces 27, 28 and 30) and 50. Nimish asked for the whole review to be built and said yes to plan/ seed
branches and merging each batch once green (20 Dec, 13:57Z). Supersedes the issues-first layout of ADR 0072 on the
register page only; ADR 0072's layers stay whole on the register's breakdown view.

## Decision

1. **Three tiles first** (row 37): Total machines (every register but Utilities and DG), Utilities, DG sets, each
   counted from the registers figure and each opening its register.
2. **Category row, then the list** (rows 29, 37): the six registers (CNC, Conventional, Process, Utilities, DG,
   Robots) under the tiles; a register opens on "{name}: {n} machines", its own summary cards and its list of
   machines, open, with the Excel download. No verdict, Fix first, worst-first table, glance or plant-wide figures.
3. **List order** (row 32): biggest category first by machine count, then machine ID in number order (VC-2 before
   VC-10). Every column still sorts.
4. **Analytics page per register** (row 37): `show=analytics` holds the controller, make and category splits, each
   on its own with its own download, and the fleet added by year. Drill-downs (row 31) and the timeline's hover
   (row 35) follow in their own change.
5. **Nothing deleted** (Nimish, 20 Nov; row 25): the register as it was (`show=breakdowns`) opens from Park for later,
   with the plant-wide figures moved there from Today (ADR 0078). OEM and Risk next draw no tab and open from Park
   for later; their pages still mark Machines.
6. **No question line on Machines** (row 37): "Which machines hurt" spoke of breakdowns. The tab row is named by the
   entry ("Screens in Machines").
7. **Compare moves to Breakdowns** (row 50), unchanged and at its old address; its place in the row waits for the
   Breakdowns review.
8. The URL parameter is `show`, not `view`: the gallery already uses `view` to pick a screen.

## Consequences

- The "often vs long" bubble chart (row 85) sits on the breakdown view until the Breakdown explorer's review moves it
  there (batch 8).
- Where the CNC summary cards sit was Bhaven's open question: they sit over the list (the proposal in his notes).
