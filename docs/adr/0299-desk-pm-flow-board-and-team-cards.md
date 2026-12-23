# 0299 — The Desk's PM tab is a flow board, and Team shows its jobs as cards

Date: 23 Dec 2026 · Thread "Rebuild the Desk per Bhaven's review". Nimish, 23 Dec 06:54Z, with a picture of the Team
tab: "instead of having this kind of empty space in between, can't we convert each job into a card, like a CRM
workflow system; a workflow view of how many PMs raised, how many approved by Production, how many scheduled for
next 15 days, next 7 days, tomorrow; so we can also see how many machines are pending production approval which are
due for maintenance in the next few days". 07:17Z: "dont remove anything from Team - like dont remove PM from team".
Approved on his card at 07:25Z ("Ship it as shown"), with desktop and phone pictures (`/mnt/project-files/desk-board-23dec/`).
Builds on ADR 0313 (the PM tab) and ADR 0295 (one card per job).

## Context

- The PM tab (ADR 0313) listed PMs as wide rows, one list under another: 9,500 px tall at 1440 px on a plant with
  about 80 open PM dates. Nothing said how many PMs sat at each step, or which ones production still had to agree.
- Team's rows ran the width of the page with the time at the far edge, and a paused job showed twice: under Working
  now and again under Waiting.

## Decision

1. The PM tab is a board of six columns, left to right: Waiting for production, Approved, Scheduled, Being worked,
   Waiting for sign-off, Done (last 14 days). Each column shows its count; each PM is a card with its machine, cell
   and plan, its day and days left or late, its people, and its one step (the same `movesFor` rules). A raised job
   nobody started stays in Scheduled. Waiting for sign-off reads the server's `signoffPending` on done dates.
2. Above the columns, the PMs due within 7 days (and overdue) that production has not agreed, soonest first, each
   with Confirm or Open. Production's agreement is the step Nimish asked to see first.
3. Six count tiles filter the first three columns by planned day: Overdue + 15 days (the default), Overdue, Today,
   Tomorrow, Next 7 days, Next 15 days. Each count is the number of cards its filter shows. Being worked, sign-off
   and Done are never filtered. Dates after 15 days stay on PM dates, with a line saying how many.
4. A column shows 8 cards, then "Show more". At 1440 px the six columns fit without a sideways scroll; below 1100 px
   the board shows one column at a time, picked by name and count.
5. No dragging between columns: a PM moves only by its step, so nothing skips production's agreement.
6. Team draws its live jobs as cards in three columns: Working now, Waiting (the reason on the card), Not started.
   Each job once; its time once, top right (worked, waited, or since reported); its people by name and role.
   Cancelled and Closed use the same cards in a grid. PM jobs stay on Team, each card marked "PM" beside its ref
   (Mine still leaves them out, ADR 0313).
7. The Open tab gains "Open tickets past their clock" under the counts, for the admin and the head, moved from Park
   for later when Park left the menu.

## Consequences

- The gallery and the Team order test pin the new order; e2e regions keep their names (Working now, Waiting, Not
  started, Cancelled, Closed).
- Gujarati for the new words is blank until the next sweep, so English shows.
