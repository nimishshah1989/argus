# 0100 — The manpower planner: one board for production and maintenance, no double booking, plans locked ahead

Date: 14 Dec 2026 · Proposed in the thread "Rebuild the manpower planner" (T4); takes effect when the PR that adds it merges (Nimish, 13 Dec: green PRs merge; 14 Dec: build the whole plan now, Bhavin's tool is the spec).

## Context

- Bhavin's Manpower Planner v0.9.0 is one HTML file that keeps one board in the browser: positions per cell, a person per shift, hours, named snapshots, a smart plan, rotation, and a Checks tab. It was run offline with its own dummy data: 219 positions, 363 people, 63% of machine hours covered as loaded, 71% with the smart plan.
- Migration 0017 (ADR 0082) gave the planner `position`, `placement`, `plan_snapshot`, eight columns on `person` and the `roster_shifts` setting. The table budget is full.
- Nimish, 14 Dec 17:19 UTC: Bhavin made this for production; the same is wanted for maintenance staff. Unplanned overtime is a real problem at the plant, so maintenance shifts and overtime are planned and locked ahead.
- His file lets a person be dropped on two machines in one shift and reports it afterwards as an error. The brief for this work asks that a double booking be impossible in the database.
- Reading his data showed three things 0017 cannot hold: what kind of post a position is (coverage counts operator posts only), whose it is, and whether a person agreed to two machines on a long shift (his survey has "two machines, 8h only" and "two machines, 10/12h", and neither follows from the hours a person agreed to: 7 people answered 12h but two machines on 8h only).

## Decision

1. **The rules are pure functions in `packages/domain/src/roster/`**, and a fixture of his file with its dummy data pins them to his figures, placement by placement. The server stores and guards; it does not re-implement a rule.
2. **Migration `0035_roster_rules.sql` adds no table.** `position.category` (staff, setter, operator, finishing, support), `position.team` (production, maintenance), `person.two_machines_long`, and a period and a lock on `plan_snapshot`. `0036_plan_lock_whole.sql` replaces one function of it (point 6).
3. **Maintenance crews are positions on the same board**, with `team = 'maintenance'`, the same production shifts and the same rules. `roster_entry` stays the dated on-call ladder; it answers "who is told", not "who is planned to work".
4. **No double booking, at the database.** A trigger on `placement` refuses a second position for a person in one shift. The one exception is his own: a person who agreed to two machines may hold exactly two positions, in one cell, at standard hours, or at long hours when they agreed to that too. The rule reads positions and cells, not machines: the second position may be a support post of the same cell, as in his file. `mayShare` in the domain is the same rule, so a refused change gets a reason. The trigger guards writes to `placement`; if a person's answer or a position's cell changes later, the `double_booked` check reports it.
5. **Overtime is planned hours past the standard 8, per day and per week**, against a weekly limit per team kept in the `roster_rules` setting, with the days worked per week. Over the limit is a warning on the Checks tab, as "hours beyond what the person agreed to" already is. No limit is set by default: a number here is the plant's agreement with its people, and none was given.
6. **A plan is locked ahead as a saved plan with a period.** An approved snapshot that carries `valid_from` and `valid_to` can be locked. While locked, nothing of the row can change except the lock itself, the row cannot be removed, and no two locked plans share a day (migration 0036 made the guard whole-row; 0035 guarded the placements, the period and the name only). For a given day the plan is the locked plan covering it, else the standing board. Unlocking is its own act with a name on it.
7. **Approving the board is saving an approved snapshot of it.** "Approved" shows while the board still equals that snapshot, so any change clears it and an undo brings it back, as in his file.
8. **Undo is a list of changes that puts the board back**, returned by the server with each change, together with the fingerprint of the board it expects, and sent back as it is, so it never overwrites somebody else's later change. His undo lives in the page's memory and is lost on reload; so is this one.
9. **Cell leaders are not stored.** A person whose roster role is a staff role leads their home cell. Each of the 30 leader names in his data has that role and that home cell.
10. **The roster module publishes three reads** (`apps/server/src/modules/roster/index.ts`): `whoIsOnMachine` (a machine, a day, optionally a shift), `whoIsFree` (a day and a shift, optionally a team) and `rosterAvailability` (per person and day over a period, the shape the PM workflow asked for: available, first shift, and `not_rostered` when the person stands nowhere). The planner keeps no leave, so it never answers `leave` or `off`.
11. **The screen is one page, `/analytics/planner`, a third tab under "Is the team coping"** (beside Manpower and Planned work, an addition to the list of ADR 0078), with his seven tabs inside in his order. The page reads the board once and counts everything with the domain functions; it sends changes, never totals. Spec note and coverage: `docs/design/v2/scope/planner.md`; wireframe `design/wireframes/S40-manpower-planner.html`.

## Rejected

- **A dated row per person per day.** His board is a standing day, and a week of it is a snapshot. Dated rows would be 363 people times every day, with nothing in them his board does not already say.
- **A table for cell leaders, sections or overtime limits.** The budget is full, and each fits something that exists: a role and a home cell, `position.section`, a setting.
- **An exclusion constraint for locked periods.** It needs the `btree_gist` extension, which the migration role may not be allowed to create; a trigger with an advisory lock gives the same guarantee without it.
- **Deriving "two machines on a long shift" from the agreed hours.** His own data contradicts it.
- **Carrying his HR-merge notes** ("linked by similar name", "joined by name", "HR check needed", "not in HR list", "code fixed from HR"). They describe a one-off merge of two sheets that Argus does not do.

## Consequences

- A rotation or a loaded plan that would double-book somebody is refused as a whole, with the names; his file applies it and lists the errors after.
- The overtime warning stays silent until an admin sets a limit.
- Unverified: his real HR data has not been seen. Six days a week is the default for the weekly overtime figure and should be confirmed with him.
