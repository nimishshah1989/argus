# ADR 0316: production writes requests on a coming PM, maintenance answers them on the job

- **Status:** accepted (23 Dec 2026; Bhaven's row PM11; Nimish picked "Approve all four" on the decision card of
  23 Dec 06:33 UTC, which describes this screen)

## Context

Production knows small faults that are not breakdowns: a coolant leak, a door that is hard to slide. A PM is the time
to look at them, but nothing told production which PMs are coming, and nothing carried their words to the technician.
The card says: production sees the PMs coming up for their cell and can write a request; maintenance sees it on the
job's checklist and answers it; the answer shows on the PM report.

## Decision

1. **The Floor's PM tab is for every login.** Production reads "Upcoming PM": the open PMs of the next 30 days, late
   ones too. An operator or supervisor with a cell of their own sees that cell; anyone else sees every cell and can
   pick one. Maintenance keeps its PM jobs at the top, with the same list under them.
2. **Production writes, maintenance answers.** A login that may raise a complaint and does not do maintenance work can
   write a request on an open PM, in its own cell if it has one. A login that may work on tickets can answer. No new
   permission, so an access map a company has changed keeps its meaning.
3. **A request belongs to one PM date**: column `pm_occurrence.requests`, at most 20 short entries, ids not names. A
   request on a missed or cancelled date stays there as "Not answered"; it does not move to the next date by itself.
4. **On the job**: the requests stand on the job's page and above the points of its checklist, where the answer is
   typed. Finish says how many have no answer, and lets the PM finish anyway: a request is not a check point.
5. **After the PM is filed** an answer already given can no longer change, because the report is on record. A missing
   answer can still be added.
6. **The answer goes back to production**: a finished PM with requests stays on the Floor list for 14 days. The PM
   report on screen and its PDF print each request with its answer, or "Not answered".
7. **Free text on `pm_occurrence`.** ADR 0082 kept free text out of this table because erasing a person did not reach
   it. Migration 0135 adds the trigger that does: it cleans the erased person's name from requests and answers, by the
   whole-word rule the other tables use.

## Not decided here

- Nobody is notified when a request or an answer is written; both are read where the work is done.
- Carrying an unanswered request to the next PM, or turning one into a ticket.

## Addendum, 23 Dec 2026: taking the machine back from the Floor

ADR 0276 lets an operator sign the PM report for production from their own login, but nothing on the Floor led there.

- The same list shows every PM finished in the last 14 days, and one whose machine production has not taken back for up
  to 90 days. A machine that waits for production stands first, under "Ready to take back".
- "Take the machine back" signs the production place on the report, with optional remarks. Who may sign and in which
  order stay ADR 0276's: maintenance first, never the same person for both, never from a shared phone. A shared phone
  is told to use one's own login.
- A PM that is being worked on stands before the coming ones.
- Agreeing or moving a PM date stays with the production supervisor, plant head and admin.
- A shared floor or repair phone lists the people who do the work there: not the admin's or the live board's seat, and
  not the plant head. A supervisor's or head's shared phone still lists the plant head. Whoever is listed can be chosen,
  and nobody else can. A phone already being used by someone now left off keeps them until it is next asked.
- The demo company has one shared floor phone, sign-in `floor`, so this can be shown.
