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

## Step c as built (22 Dec 2026)

- **The number stays on filing.** Rule 2 said the number comes at handover; as built the job takes its `PM-` number
  when its report is filed (the close), as Bhaven's PM8 says ("only then does the PM get its ticket number"). The
  handover is a signature on the filed report, not a second close, so time on the job stops when the work ends and
  the Desk never holds a finished PM open waiting for production.
- **Signatures, not stages in a column.** A filed report carries `pm_report.signoffs` with three places, as on the
  plant's form: `maintenance` (Maint. supervisor), `production` (Prod. supervisor, the person taking the handover)
  and `review` (Reviewed by, the maintenance head or works manager, with remarks). Each is one person from their own
  login, signed once, with the time and their name as it was then; remarks are optional on every place.
  `POST /api/v1/tickets/:id/pm-signoff` writes one place; a close cannot carry signatures. The stage is derived:
  `handed_over` once production has signed, `reviewed` once reviewed, else `submitted`.
- **Who signs where.** Maintenance: supervisor, head, admin. Production: operator (as themself), supervisor, plant
  head, admin. Review: head, plant head, admin. Production signs only after maintenance, and the same person cannot
  sign both. The roles do not split production from maintenance supervisors, so this is the closest honest rule
  until they do; Bhaven to confirm.
- **A filed report that is filed again** (a late report) starts its signatures again: the signed sheet has changed.
- **PDF.** `GET /api/v1/tickets/:id/pm-pdf` prints the filed report in the order of form CE-MTN-F-10: header with
  doc no, machine, plan date (the PM date), actual date, category and cell; points by section with their notes and
  Done marks; readings with units, out-of-limit ones marked; comments per section; meter, why points were not done,
  remarks; then Attended / done by (lead, everyone who joined, anyone with time), Reviewed by, Prod. supervisor and
  Maint. supervisor. Until all three have signed it carries a status line naming what is missing ("Draft: Not signed
  by maintenance · Not handed over to production · Not reviewed"). A job not yet numbered prints "PM, not numbered
  yet", never its provisional reference. Who may print: anyone who reads the PM dates (`pm.view`). No drawn
  signature: the plant tool's signature pad is replaced by the signer's own login.
- **Rule 7 (PM12).** The maintenance head (anyone who plans PMs) may confirm a date; the date records who confirmed it
  and when. Proposing another date stays production's (maintenance moves a date instead), and the head's PM list does
  not ask them to confirm: it is a right, not a duty. `pm.answer` itself is unchanged.

## Addendum, 23 Dec 2026 (live demo check of PR 1153)

- **Sign order.** Maintenance signs first, then production takes the machine back, then the review. A place signed
  out of order is refused with 409 and says which place must sign first.
- **No self-review.** The person who signed maintenance cannot review the same report, and the reviewer cannot be
  the maintenance signer. When the head signs maintenance, the plant head or an admin reviews, so no report is
  left without a possible reviewer.
- **Reports filed before sign-off existed.** A report filed before PR 1153 has no sign-off record at all. It shows
  one quiet line, "Filed before sign-off was in the app, so it has no signatures here", offers no place to sign
  (signing gives 409), and its PDF prints no draft status line. A report filed from now on starts with an empty
  sign-off record.

## Addendum, 23 Dec: a PM job opens on its checklist

Nimish found the checklist only as text on the demo: the tickable form opened only from "Finish PM" after "Start
work", and the PM date page printed the points as a list. Now a PM job being worked opens straight on its Finish PM
form for anyone the action rules let file it, wherever the job is opened from; Back keeps the job page. A PM job's
start button reads "Start work and open checklist", and "Start the job now" on a PM date goes to the job. The form,
its draft saving, the finish check, the not-done reason and the sign-off order are unchanged.

## Addendum, 23 Dec: the check of every role

- **Nobody reviews a PM they signed.** The person who took the machine back for production cannot review the same report,
  as already held for the maintenance signer. The head, the plant head and the admin may all review, so one is left.
- **"Start the job now" is one press.** It raises the job and starts the work for whoever pressed, so the job opens on
  its ticks. When other people were put on the date, the job is raised and waits for one of them. A start of work the
  server refuses leaves the job raised.
- **"Who did it" names everyone put on the date.** Someone with no time on the job reads "Put on this PM, no time
  logged". The PDF's "Attended / done by" still names only the people who were on the job: it is a signed record.
- **The PM calendar read is open to everyone who reads the PM dates** (`pm.view`), so a technician's PM tab lists the
  PMs done without a planned date too.
- **One set of stage words.** The flow board Nimish approved names the stages: Waiting for production, Approved,
  Scheduled, Being worked, Paused, Done, Missed. The Floor, the PM dates, the calendar, the year plan and the machine page
  read the same words from one place. A raised job nobody has started is still Scheduled.
- **A PM is not a complaint.** Whoever starts a PM is stored as its reporter; "My complaints" leaves planned work out.
- **A job without a number is called "PM job"** beside its machine. The PDF keeps its own line saying it has no number.
- **A filed report keeps the points it was filed on.** Since PM types let anyone who plans PMs reword a checklist, the
  server stores the title and the points with the report when it is filed. The ticket page and the PDF print those. A
  report filed before this has none stored, and reads today's list as it did.
