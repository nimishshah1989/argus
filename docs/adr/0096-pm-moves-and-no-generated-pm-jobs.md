# ADR 0096: Every PM without work drags, and no PM job is raised by the old generator

- **Status:** accepted (22 Dec 2026, Bhaven's PM notes PM7, PM10 and PM23; Nimish: take the calls, tell Bhaven after)

## Context

Bhaven's 22 Dec notes: some machines will not drag in the PM calendar (PM10), the calendar seems to create a ticket
for every PM (PM7: the old WR-51479), and nobody knows what "Move to date" does (PM23). The causes:

- ADR 0095 lets only a proposed, notified or confirmed date move. A locked date (and the `assigned` stage, which is
  locked with people) had to be unlocked first, and nothing on screen said so.
- The old `pm.generate` job (ticket 49c) still runs every night and raises a `WR-` job for any machine with a plan
  and no open planned date. Those jobs show in the calendar as open jobs and in the Desk.
- "Move to date" is the keyboard twin of a drag, listed only for the jobs that can move.

## Decision

1. `move` is allowed from `locked` too, as long as the date has no job. It is a maintenance move like any other: the
   date goes back to `proposed` on its new day, unlocked, and production is asked again. People stay on it. A date
   whose job is open is refused with "This PM has its job open". The calendar marks locked and assigned dates
   movable.
2. `pm.generate` is no longer scheduled; the start of the worker removes its nightly schedule. Its code and queue
   stay, so it can be run by hand, until the new PM flow (Bhaven PM8) replaces it. Planned dates are the only source
   of PM work.
3. "Move to date" is renamed "Move to another day"; the jobs table lists every job, and a job that cannot move says
   why (work started, or the date is over).

## Consequences

- A locked date moved by mistake has to be agreed and locked again.
- Until the new flow (PM8) replaces it, two paths still raise a PM job: the daily run on a locked date's day (ADR
  0095 point 6), and a drag of a plan's projection (a plan with no planned date, which no Cosmos machine has after the
  21 Dec load). PM8 moves the job number to the filed report and removes both.
- The 22 old `WR-` jobs raised by the generator before 15 Dec stay open until an admin cancels them.

## Addendum (22 Dec 2026, demo test of a locked PM's move)

The first build of point 1 still took the people off a moved date (the old ADR 0095 rule), and the date's "Due on"
followed it to the new day. Both are fixed:

- A move to another day keeps the people on the date, as point 1 says. A person kept on it who is not free on the
  new day (on another confirmed or locked PM that day, or away on the roster) is marked "not free that day" on the
  PM dates list and page; nobody is taken off by the system. Maintenance changes the people once production agrees
  the new day.
- The day it moved from becomes its target day (ADR 0099 `target_on`) unless it already has one, and the calendar's
  "Due on" reads the target day. So a moved PM still shows the day it was due, and its tolerance window stays where
  the plan put it instead of moving with every drag.
