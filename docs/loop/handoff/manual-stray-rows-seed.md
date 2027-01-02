# Plan seed: stray rows under manual answers (2 Jan 2027)

Seen on Cosmos in Find a fix: every alarm search also listed the Troubleshooting manual's introduction to its alarm list,
and a page-19 table the reader could not cut into rows (loose letters, then pieces of alarms 1015 and 1020).

Test `apps/web/src/screens/v2/manual/stray-rows.test.ts` (made-up rows):

- an alarm row with no cause, no steps and few real words is hidden; one with a cause but mostly codes stays;
- when an alarm row is shown, a passage that introduces an alarm number range, or holds uncut alarm table pieces
  ("Cause(s):" / "Troubleshooting:"), is left out; other passages stay.

Build: `shownRows` in apps/web/src/screens/v2/manual/model.ts.
