# Handoff — T4, the manpower planner (14 Dec 2026)

**Thread:** "Rebuild the manpower planner" · **Branch:** claude/project-thread-koa17j

## Done

- `packages/domain/src/roster/` (import as `@uptimo/domain/roster`): the planner's rules as pure functions of a
  `RosterBoard`. Coverage and the day's bars (`positionBars`, `hoursOf`, `shiftCounts`), `smartPlan` (12h pairs, two
  machines), `planMetrics`, `rosterChecks`, `overtimeOf`, `rotate`, `comparePlans`, `gapRows`, `applyChanges` with its
  undo, and the reads `whoIsOn`, `freeIn`, `shiftsOfPeople`.
- The fixture `packages/domain/test/fixtures/roster-planner-v090.json` is Bhavin's Manpower Planner v0.9.0 run offline
  with its own dummy data: the board as his file loads it and the figures his screens show. People are renamed
  "Person 001".. in the order his lists sort them. The tests reproduce, exactly: 219 positions, 363 people, 63% covered
  now, 71% with the smart plan, each of his four option sets placement by placement, his Gaps table, his rotation
  preview and the counts of his Checks tab.

## Decided here (ADR 0100 follows with the migration)

- A person may stand on two positions in one shift only if they agreed to two machines, both are in one cell, and the
  shift is standard (or they agreed to two machines on a long shift). `mayShare` says so, the database will enforce
  the same rule, and `applyChanges` refuses the change with a reason.
- Undo is a list of changes that put the board back, checked against a fingerprint of the board, so it never
  overwrites somebody else's later change.
- Cell leaders are derived: a person whose roster role is a staff role leads their home cell. Each of the 30
  leader names in his data has that role and that home cell.

## Not carried from his Checks tab

- "Linked by similar name", "Joined by name", "HR check needed", "Not in HR list", "Code fixed from HR": notes his
  one-off HR sheet merge left on people and positions. Argus has no such merge.
- "Placed outside home cell": switched off in his v0.9.0 (the rule always passes), so it is not built.

## Added to his rules

- `more_than_one_shift`: a person standing in two shifts of one day (six people in his dummy data).
- `overtime_over_limit`: planned overtime per week over the plant's limit for the person's team (Nimish, 14 Dec:
  maintenance overtime is planned and locked ahead).

## Next

Migration 0035 and ADR 0100, the `roster` server module, the published reads, then the screens.

## Unverified

- His real HR data has not been seen; every figure is from his dummy data.

## Landing note (15 Dec)

Main was merged in after PRs 945, 956 and 959 landed; only the pinned lists (migration artifacts) needed a union. Plan-base moved to that merge commit with Nimish's yes.
