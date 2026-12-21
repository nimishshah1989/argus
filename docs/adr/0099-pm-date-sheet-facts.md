# ADR 0099: A planned PM date keeps its target date, machine shift and routine

- **Status:** accepted (coordinator, 21 Dec 2026: "add Bhaven's Target date, Machine shift and Routine columns
  properly (migration in your reserved block, importer, screen)")

## Context

Bhavin's PM Plan sheet (form CE-MTN-F-02) gives each planned PM date three more columns: Target date, Machine shift
and Routine. ADR 0249 left them blank in our sheet because `pm_occurrence` had nowhere to keep them, and review row 44
asks for "plan and target dates, done dates, shift and routine" on the machine page. His 21 Dec export: 260 of 441
dates carry a target date (0 to 11 days before the plan date; the plan date is the target spread over the week), 15
carry Machine shift "yes" (each matches a move in his `pmMoves` setting and a "Machine shifting" job on the same
machine and day), and none carries Routine. His platform's own field names are `target`, `viaMove` and `routine`.

## Decision

1. Migration `0030` adds three columns to `pm_occurrence`: `target_on date`, `machine_shift boolean NOT NULL DEFAULT
false`, `routine boolean NOT NULL DEFAULT false`. No new table: they are facts of one date.
2. `pnpm pm:dates` reads the three columns ("yes" is true). It writes them on every date it adds, and on a date it
   already holds it sets them to the file's values whatever the date's state: they describe the date and change no
   workflow, so a done or locked date takes them too. The count is reported as "details set".
3. The occurrence reply carries `targetOn`, `machineShift` and `routine`. The PM Plan sheet prints them (supersedes
   ADR 0249's "stay blank" consequence).
4. The PM dates page shows the target date under the planned day when they differ, and a pill for a machine shift
   and for routine. The drawer prints all three.

## Consequences

- Nothing in the app sets these from a screen yet; they come from the loader. A date the app creates has no target
  date and both flags false.
- The meaning of Routine is not written down anywhere we hold (no row of his export sets it). It is stored and shown
  as he gives it; its label should be confirmed with Bhaven.
- Revert: `down/0030_pm_occurrence_sheet_facts.down.sql` drops the columns.
