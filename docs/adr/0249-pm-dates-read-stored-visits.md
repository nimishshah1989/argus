# ADR 0249: Every PM date on a page or sheet is a stored planned PM date

- **Status:** accepted (coordinator, 21 Dec 2026, on Nimish's ask to match Bhaven's updated PM plan)

## Context

Since PR 985 the plant's PM plan is stored as planned PM dates (`pm_occurrence`, ADR 0095): one row per visit, each
with its source, state and done day. Two places still worked a date out of the plan instead: the workbook's PM Plan
sheet printed one "next due" per machine (last done + interval, ticket 50 R15), and the PM plans settings page showed
the same guess in its "Next due" column and its overdue takeaway. On Cosmos only 3 of 132 machines' dates matched
Bhaven's 21 Dec export (for example a machine due 22 Dec by the interval is planned for 10 Jun 2027).

## Decision

1. The PM Plan sheet prints one row per stored planned PM date, as Bhavin's sheet does: plan date, source, record id
   and done day. A cancelled date prints no row. This supersedes ticket 50 R15 (one next due per plan).
2. A PM plan's next date on the PM plans page is its earliest stored date still to be done (proposed, notified,
   confirmed or locked). A plan whose dates are all done or missed has no next date.
3. Only a machine (sheet) or plan (page) with no stored date at all falls back to the interval rule, so a plant that
   has not loaded its dates still sees its plans.

## Consequences

- The sheet's row count is the number of stored dates (about 440 on Cosmos), not one per machine.
- Bhavin's "Target date", "Machine shift" and "Routine" columns stay blank: the stored dates hold no such fields.
- The PM calendar already reads stored dates (ADR 0148). The legacy PM job generator (`pm-generate`) is not changed
  here.
