# ADR 0317: one day of the PM calendar as a page, with each person's hours against it

- **Status:** accepted (23 Dec 2026; Bhaven's row PM32; Nimish picked "Approve all four" on the decision card of
  23 Dec 06:33 UTC, which describes this page)

## Context

The PM calendar shows which machines have a PM on a day. It does not show who does them, how long they should take, or
whether anyone has time left for one more. Bhaven asked for a day to open with its PMs, people and free hours. The card
says: every PM that day with person, type and estimated time; a bar for each person against their working hours, with
the free hours left; add or move a PM into the free space.

## Decision

1. **A page, not a panel** (ADR 0170): `/analytics/pm-day/:day`, opened by pressing a day's number or its empty space on
   the calendar. It reads `GET /api/v1/pm/day?day=`, for whoever reads the planned PM dates. Its PMs are the calendar's
   own for that day, so the two never differ. No new table or column.
2. **The time of a PM is its standard time**, which the PM types bring (rows PM30 and PM31). Until a plant has set it,
   the PM reads "Time not set". It is never counted as zero: whoever is on such a PM has no known free time, is drawn
   striped, and is left out of the team's free hours, and the page says how many people that is.
3. **Working hours come from the roster** when it plans that day: the person's shift, or their agreed longer hours.
   Otherwise everyone gets the plant's shortest active shift, and the page says so in words. Bhaven has not given
   hours per person (row 68). Breaks are not taken off.
4. **The people are the maintenance team who do the work.** A head, a plant head, the admin and the live board's login
   are left out, unless one of them is on a PM that day.
5. **Free space is filled with the moves that exist.** Add a PM (maintenance planning), move one here (maintenance
   moves; production proposes the day), put a free person on an agreed PM. Production is asked to agree as always. The
   page adds no rule and no permission of its own.
6. **A day that is over, and a Sunday, offer nothing**: no free hours, no buttons. What was planned still shows.

## Limits

- The server still allows a person one PM a day, because without standard times nobody can say whether two fit. So a
  person who is on a PM has no "Put on a PM" button, even with hours left. That rule can loosen once times are set.
- Breakdown work is not on the bar: nobody can plan it.
