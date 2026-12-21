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

## Addendum, 21 Dec 2026: the loader's replace mode

Bhaven updates the PM plan in his tool, and `pnpm pm:dates` was add-only: a date he moved stayed at its old day and
the new day was added beside it. `pnpm pm:dates <file> --replace` makes the stored future match the file:

1. Only a date nobody has acted on changes: proposed or notified, on or after `--today`, with no job and no people.
   Done, missed, confirmed and locked dates, and every date before `--today`, stay.
2. Per machine, the stored dates the file dropped are paired in date order with the file days not yet stored: each pair
   is a move (the row keeps its id and goes back to proposed). Unpaired file days are added; unpaired stored dates are
   cancelled, never deleted. A cancelled date the file holds again comes back as proposed.
3. A stored missed date the file now marks done becomes done on the file's day. Nothing else in the past is rewritten.
4. A future date a person has acted on that the file no longer holds is kept and listed.
5. The dry run prints the diff per machine (machine codes and days only) and the counts; `--apply` writes it in one
   transaction and records the counts in the audit trail. Machines not in the file are not touched.
