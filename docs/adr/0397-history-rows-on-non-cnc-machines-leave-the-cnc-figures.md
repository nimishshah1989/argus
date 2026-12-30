# 0397 — History rows on non-CNC machines leave the CNC figures

Date: 30 Dec 2026 · Thread "Fix issues from Bhaven's video". Follows ADR 0396 and amends ADR 0068.

## Context

Bhavin's 14 Dec export wrote his Conventional, Utility and Process breakdowns into the Breakdown Log sheet next to the
CNC rows, marked by a `section` column (29 rows, 22 tickets, all phone entries from 2 Nov to 11 Dec 2026). The cutover
importer ignores `section`, so they became history rows, and `countedLog` kept every history row whatever its machine.
Bhavin's own CNC figures never counted them: his `filterBD` keeps a row only when its machine is on his CNC list, and
his other machines' breakdowns live in `state.otherBD`. So Uptimo's breakdown count included them, while its downtime,
BD %, MTTR, MTBF and A1–A4, which read production machines only, did not.

## Decision

1. `countedLog` drops a history row whose machine is known and whose segment is not CNC. A history row on a machine
   the plant's lists do not hold stays, as before. Live rows are unchanged (production machines only).
2. Such a row goes into the other categories' log (ADR 0213) through the existing rule (not in the counted log, has a
   group), so it shows on the Breakdown log under its type.
3. A machine page of a non-production machine reads every breakdown on it (history and app), so nothing disappears.
4. The Robot stays on the CNC list, as in Bhavin's tool. The cutover files it in a `Robot` segment of its own (BOXY on
   Cosmos), but his CNC Machine Master holds it with category Robot, and the engine's registers, tiles and checks are
   written for that (segment CNC, category Robot, left out of production data). The analytics loader reads the `Robot`
   segment as CNC with category Robot, so it is neither dropped from the CNC figures by point 1 nor missing from the
   CNC register, the Robots register page, the machine count tiles and the expansion timeline.

## Effect (14 Dec export, 2026 to 14 Dec)

Total breakdowns 1,548 → 1,526; no-downtime hours 316.5 → 312.4; complaints per day 4.45 → 4.39; 11 non-CNC
machines leave "Machines that hurt most". Point 4: CNC machines 129 → 130 and the Robots register page 0 → 1
(BOXY), if Cosmos holds it in the Robot segment as the cutover files it. Downtime, BD %, MTTR, MTBF and A1–A4 do not change. Held for Nimish and
Bhaven to see before it merges.
