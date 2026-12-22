# Handoff: bug sweep pending points (22-23 Dec 2026)

Asked by Nimish ("fix everything; all pending points"), passed on by the coordinator at 23:33Z.

- Pickers: `/config` people carry `systemOnly` (every login is `board` or `admin`; a person with no login is not a seat). `repairPeople` (Hand to, Done By, Supported By) and the settings pickers (roster, ladder, asset register) leave seats out. Names still read on history.
- Work clock left running: over 12 h (`LONG_CLOCK_MIN`, packages/shared/src/work-clock.ts) in one stretch on the ticket page, or on one breakdown on the machine page, shows "{time}, includes a clock left running over 12 h". Stored minutes unchanged. WhatsApp/PDF "Who worked" lines are not flagged yet.
- Settings > Machines: no own add sheet (`addable: false`); its Add machine links to `/analytics/machines?add=machine`, which opens the register's form.
- Spares stock file: a known spare keeps its unit; a unit difference alone is not a "changed" row. New spares take the file's unit.
- Checked: new tests (server `sweep-pending-points.test.ts` on real Postgres; web `long-clock`, `people-lookup-seats`, `one-add-machine`; shared `pickable-people`), spares/settings server suites, fast suite (tools/* fail only for missing private data, same on main), typecheck, lint.
- Not checked: Bhaven's live demo (no sign-in from here), real phones.
