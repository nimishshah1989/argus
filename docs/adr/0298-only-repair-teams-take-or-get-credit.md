# 0298 — Only the repair teams take a ticket or get credit for a repair

Date: 22 Dec 2026 · Thread "Rebuild the Desk per Bhaven's review". Found by the whole-app bug sweep on a local copy of
the demo (main 4d79dd5).

## Context

- The ticket's "Hand to" list (transfer) offered every active person: operators, the plant head and the "Shop Floor
  Board" person behind the TV login. The server took a hand-over to the board (it checked only that the person was
  on). Since ADR 0219 (D4), only the named receiver may pick a handed-over ticket up, so a hand-over to the board
  would wait for a supervisor's Assign.
- The close report's Done By (three boxes) and Supported By offered the same everyone. A repair could be credited to
  an operator or to the TV screen, and those names feed the manpower figures.
- Done By started empty when the ticket had no lead (a pause clears the lead), even if the closer did the work.

## Decision

1. The repair teams are `maintenance` and `vendor` (`person.team`, set in Settings > People). `@uptimo/shared`
   `REPAIR_TEAMS`, `isRepairTeam`, `repairPeople`.
2. Hand to (transfer), a pause's hand-over and an assign take only an active person of a repair team who does not
   sign in only as an operator, the board's screen or the plant head (a person's team defaults to maintenance, so
   the team alone would let the board through); the server answers 422 on the field otherwise ("Only the
   maintenance team or a vendor can take a ticket").
3. Done By and Supported By list only repair-team people. Observed By stays open to everyone (an operator often
   observes the fault).
4. Done By's first box starts with the lead, else the closer if they put time on the ticket, else whoever put in the
   most.
5. The server does not refuse report people outside the repair teams: imported history and past reports name them.

## Consequences

- A technician whose person record is on the production team cannot be handed a ticket until Settings > People
  puts them on maintenance. The people-rules test's receiver is a maintenance person now.
