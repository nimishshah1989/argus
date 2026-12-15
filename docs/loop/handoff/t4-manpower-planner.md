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

## Server (second pull request)

- Module `apps/server/src/modules/roster/`, routes under `/api/v1/planner` (contract `packages/shared/src/planner.ts`):
  the whole board in one read; `POST /changes` applies a list of edits all or nothing and returns its own undo; a
  refused change answers 200 with `applied: false` and every reason. Positions, a person's planner details, shifts
  and rules, saved plans with approve, lock, unlock and load. Every write leaves an audit line without names.
- Migration 0036: on a locked plan nothing may change but the lock itself.
- Published from `roster/index.ts`: `whoIsOnMachine`, `whoIsFree`, `rosterAvailability`. A day is answered from the
  locked plan that covers it, else from the board as it stands.
- Tests: `apps/server/test/planner.test.ts` (25): roles, tenancy, double booking refused by the command and by the
  database, undo, stale edit, plan compare, approve, lock, the maintenance overtime warning, the published reads.

## Screen (third pull request)

- `/analytics/planner`, a third tab under "Is the team coping": `apps/web/src/screens/v2/planner/`. His seven tabs.
  Spec note with the coverage table: `docs/design/v2/scope/planner.md`. Journey: `apps/web/e2e/planner.spec.ts`
  (desktop and phone).
- The wireframe approval is not recorded in `design/approved.json`: that is Nimish's to record (ADR 0083).

## Not built

- Drag and drop on the board, and his time-axis bars: the board is a table with a picker.
- "Place by allotment". Per-user cell scope for editors. Printing has no layout of its own.
- Editing a position's name, cell or head count after it is made (the route exists; the screen only switches it off).
- No data is loaded: his file is dummy data and the plant's HR list has not been seen.

## Next

- Nimish or Bhavin: the weekly overtime limit per team, the days worked per week, the real HR list.
- A Gujarati speaker reads `packages/shared/src/i18n/planner*.gu.ts`.

## Unverified

- His real HR data has not been seen; every figure is from his dummy data.

## Landing note (15 Dec)

Main was merged in after PRs 945, 956 and 959 landed; only the pinned lists (migration artifacts) needed a union. Plan-base moved to that merge commit with Nimish's yes.

- The Gujarati wording.
- The planner at his real size (219 positions, 363 people) in a browser: the rules are tested at that size, the
  page was run with a small plant only.
