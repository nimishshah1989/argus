# ADR 0276: A PM runs as unnumbered work and gets its PM number when its report is handed over

- **Status:** accepted (22 Dec 2026; Bhaven's notes PM8, PM12 to PM17; Nimish: take the design calls, tell Bhaven after)

## Context

Bhaven's order for a PM (PM8): planned, production agrees, a team member is assigned and sees it on his Desk, he works
and files the PM report, and only then does the PM get its ticket number. Today a start (by hand or by the nightly
`pm.advance` on a locked date's day) raises a `WR-` ticket at once, so the Desk shows an open ticket with a number
before any work. PM14 and PM15 ask for the ticket's working tools on a PM: join and leave with times, updates,
photos, spares, time. PM16 and PM17 ask for the plant's form (ADR 0275) filled in the app, a review with remarks,
a handover signed by production, and a PDF like form CE-MTN-F-10, as a draft before sign-off and final after.

## Decision

1. **The work is still a ticket, without a number.** Starting a PM opens a ticket of channel `pm` as today, so join
   and leave, updates, photos, spares and time are the ticket's own (PM14, PM15). Its reference is provisional,
   `PMD-<n>` from its own counter, and no screen, export or message shows it: they say "PM, not numbered yet".
2. **The number comes at handover.** Handover and close gives the ticket its number `PM-<n>` from a new `PM` counter
   and closes it, in one transaction. A PM cancelled before handover never takes a number. The old `WR-` PM tickets
   keep theirs.
3. **No ticket before a person starts.** `pm.advance` no longer raises a job on a locked date's day; it tells the
   assigned people the PM is due (it still marks missed dates). A drag of a plan projection makes a PM date, not a
   job (ADR 0096 already did this for dates).
4. **The report is saved as it is filled.** The PM report on the ticket (`breakdown_report.pm_report`, D17) gains:
   a note per point, a comment per section, remarks, the people who did it (from the ticket's join and leave
   records, up to three named on the form), and a stage: `draft`, `submitted`, `reviewed`, `handed_over`. A draft
   save is a partial write that never closes the ticket.
5. **Review and handover.** The maintenance head or works manager reviews a submitted report and writes remarks;
   maintenance may change the report after review, and the remarks stay. Handover records the production and the
   maintenance supervisor who signed, and the time. Only then does rule 2 run.
6. **One PDF, two states.** Generate PDF works at any stage after submit and follows form CE-MTN-F-10. Until
   handover it carries a status line: "Not signed", "Not handed over" or "Not taken by production".
7. **Maintenance can confirm a date too** (PM12): the confirm action is open to the maintenance head as well as
   production, and records who and when.

## Consequences

- The Desk shows an assigned PM as a task for its people (PM8), from the PM date, not from a ticket.
- Figures that count PM tickets count numbered ones; time on a PM still counts from start.
- No limits and no mandatory points until the plant gives them (PM18).
- Built in steps: (a) numbers and no auto-raise, (b) the report form and draft saves, (c) review, handover, PDF,
  (d) demo samples of a full PM (PM19).

## Step b as built (22 Dec 2026)

- The draft is `ticket.pm_draft` (migration 0120), a column and not a table: one per open PM job, never queried
  across jobs. `PUT /api/v1/tickets/:id/pm-draft` writes the whole draft (points not done, readings, a note per point,
  a comment per section, the closing comment) with the server's time and person, for any login that works on jobs,
  on an open PM job only. It is not checked against the plan; the close is. The close clears it.
- The finished report (`pm_report`) gains `notes` (by checklist item id) and `sectionComments` (by section name),
  each left out when empty. A note on a point not on the checklist, or a comment on a section the form does not
  have, refuses the close.
- The form saves a moment after each change and retries on its own when the network fails; it opens with what was
  saved, so leaving the page or changing phone loses nothing. "Who did it" lists the job's lead, everyone who
  joined, and anyone with time on it, with their minutes.
- Every point starts unticked, as on the plant's own tool (Bhaven: "tick each checkpoint"); the list shows "n of N
  ticked" and each section has Tick all. Until now the PM close started every point ticked, so a Finish on an
  untouched form recorded every check as done; that default is gone.
- Finish files a complete report at once. A report with gaps first opens "Before you finish": the unticked points
  and the empty readings by their words. Unticked points need a reason (`pm_report.undoneReason`, kept only when a
  point is not done); empty readings are a warning. The phone asks; the server stores the reason and does not
  require it, so an older phone still closes.
- Times on the form are the plant's (its time zone), not the phone's.
- The submit is still the close (the job takes its `PM-` number on it) until step c adds review and handover.
