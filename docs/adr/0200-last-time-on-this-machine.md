# 0200 — Last time on this machine

Date: 20 Dec 2026 · Thread "Rebuild the Desk per Bhaven's review". Bhaven's review notes (19 Dec), row 76:
"When a new ticket is booked and a team person starts work on that machine, show what happened last time on this
machine and who did what. The summary tells them whether the problem is a repeat or a new type." Nimish asked for the
whole review to be built (20 Dec 13:45Z) and said yes to plan/ seed branches and merging each batch once green (13:57Z).

## Decision

1. **Where.** A "Last time on this machine" card on the ticket page, right under Actions, while a breakdown or support
   call on a machine is open, being worked or waiting. That is where Start work is pressed and where the job is worked
   from Mine. Work requests (no machine) and closed tickets do not show it.
2. **What.** The machine's latest closed breakdown reported before this one: when (date and how long ago), the
   problem, what was done (the report's corrective action, else the close note), spares used, repair time (the
   report's, else the ticket's figures), and who did it (the report's done-by then supported-by, else the people on
   the ticket, else who closed it). "Not written" where nobody wrote it. A link opens that breakdown.
3. **Repeat or new.** When work starts the ticket has no report category yet, so the two problems' words are
   compared: glossary terms first (so spelling variants agree, `@uptimo/domain/glossary`), else the longer words.
   Half or more of the smaller set shared is "Looks like the same problem again"; nothing shared is "Looks like a new
   kind of problem"; a problem with no telling words ("not working") is "Not enough words to compare". The wording
   says "looks like" on purpose: it is a hint for the technician, not a diagnosis.
4. **No new data.** Read from the existing ticket list (`machineId`, closed, newest 20) and the previous ticket's
   detail. No route, table or migration.

## Not built (row 77, on hold)

The "View last 10 breakdowns" button is Bhaven's idea still to decide. It is proposed separately and not built.
