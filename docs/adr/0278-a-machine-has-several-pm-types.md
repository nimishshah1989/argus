# 0278 — A machine has several PM types; the full PM is the first and does not change

Date: 23 Dec 2026 · Thread "Build the PM workflow end to end". Bhaven's 22 Dec review, rows PM30 and PM31. Nimish
approved the new screens on the card "Approve all four" (23 Dec).

## Context

- Cosmos knew one PM per machine: the full one, with a frequency and a checklist. Bhaven's plants also run a 15-minute
  daily check by the operator, a weekly 3-point check and others, each with its own frequency, time and points.
- PM31: the list of types is the company's, kept by the admin and set per machine category. PM30: the machine page
  lists every PM of that machine, and a machine may differ from its category.
- The time a PM takes was stored nowhere, so nobody could plan a day (PM32 needs it).

## Decision

1. A new table `pm_type` (migration 0121): name, machine categories or one machine, interval, standard minutes, who
   does it, whether production is asked, checklist, active. It is one more table in D17's budget: `pm_plan` cannot hold
   it, because a type is shared by many machines and a change to it must reach them all.
2. A machine takes a type through one `pm_plan` row with `pm_type_id`. An empty interval, time or checklist on that row
   means "as the type says". A row with no type is the **full PM**: every existing row, untouched.
3. The admin keeps the list (Settings > PM types). Whoever plans PMs sets one machine's own frequency and time,
   switches a type off there, or adds a type for that machine alone.
4. **A check is ticked on the spot.** A type the operator does, or one that comes round more often than every 7 days,
   gets no planned dates and no job. The calendar counts it per day. A job a day on every machine would bury real work.
5. Any other type gets its next date on the calendar from the nightly run, one per machine. First dates are spread over
   the first round so they do not all fall on one day. A Sunday moves to Monday.
6. Production is asked to agree the day only when the type says so (`ask_production`, off by default). Without it
   the date is agreed and locked as it is made, so it reads "Scheduled", takes people and starts like any locked PM, and
   moving it does not ask anybody.
7. The job of a typed date carries the type's own checklist, name and mandatory points.
8. The full PM's dates, one-PM-a-day rule, compliance, figures and workbook sheet count the full PM only. A weekly
   check done on time must not hide a missed full PM.

## Consequences

- With no type set up nothing changes on any screen.
- Ticking a check at the machine has its own record: see the addendum.
- `standardMinutes`, `typeName` and `direct` are optional on the replies, so older clients keep working.
- Unknown until the plant uses it: whether 7 days is the right line between a check and a job.

## Addendum, 23 Dec: ticking a check at the machine

1. A new table `pm_check` (migration 0122): one row per machine, type and plant day, with who ticked it and each point as
   OK or not. The first tick of a day stands. The plan's `last_done_on` moves with it, so "next due" stays one rule.
2. It is ticked on the Floor's PM tab, under "Checks today", which is not there while a login has none. The operator's
   checks are for everyone who may report a problem on that machine; maintenance's own are for whoever works on jobs.
3. Every point needs an answer before it can be saved; nothing is ticked at first. "All points OK" is one press, on
   purpose: a 15-minute round on a phone must not take 30 taps.
4. **No free text on a check.** A point that is not OK is named, and "Report the problem" opens the ordinary report on that
   machine. So a fault becomes a ticket with a clock and an owner, instead of a note nobody reads.
5. The calendar's "Checks this month" says for today and the days behind how many machines had the check, how many were
   done and how many had a point not OK. The days behind are counted with the frequency of today: changing how often a
   type comes round also changes what its past days say.

## Second addendum, 23 Dec: PM setup, one page per kind of machine

Nimish, 23 Dec: PM should be a configuration. A company says, for a kind of machine, which PMs it gets, how often and
with which checklist; every machine of that kind has them, some machines are left out, and one first date fills the
calendar.

1. Settings > "PM types" becomes **PM setup**: pick a kind, see its full PM and its other PMs, which machines have each,
   and the day each comes next on every machine. The admin keeps the PMs; whoever plans PMs sets machines and dates.
2. **Leaving a machine out needs a reason** (`pm_plan.off_reason`, migration 0123). An exception nobody can explain is
   how a machine silently stops getting its PM. Machines left out before this have none and stay as they are.
3. **The next date is firm, the later ones follow it.** Only the next one is stored; the calendar works out the rest from
   it, so moving one moves those behind it. First dates are typed per machine, or filled for all: on one day, or spread
   over the round. A day that asks too much is named before the save; it is a warning, not a refusal.
4. **The full PM plans itself only on machines that were given a date here** (`pm_plan.starts_on`). Machines on the
   plant's loaded plan keep their dates and nothing appears on them by itself. It still takes one free working day each.
5. **"The bigger PM covers it"** is a tick per PM (`pm_type.covered_by_bigger`), off by default and never for a check.
   With it, a smaller PM due near a longer one on the same machine is counted as done by it and moves on a round.
6. **A point can be a measurement** with a unit and limits, and any point can be one that must be done before the PM is
   closed. The server already kept both; the page now writes them.
7. A save is all or none: one refused machine leaves every machine as it was, and the answer names it.
