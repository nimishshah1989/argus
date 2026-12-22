# Handoff: whole-app bug sweep (22 Dec 2026)

- How: a local copy of the demo company (local Postgres, `pnpm demo:create`, server + vite), every page opened as each role (admin, plant head, head, two supervisors, technician, operator, board) at desktop and phone size; the breakdown flow driven through the UI (raise, start, pause, resume, transfer, close with report and a spare, production sign-off) with the saved rows checked in the database; offline, double tap and an ended session tried on the floor raise. Nothing touched Cosmos or Bhaven's demo.
- Fixed here:
  - Technician machine page: "Work done" and "Done by" read "—" on every past breakdown, "People who worked on it" said nobody, and imported breakdowns had no downtime. A report close leaves the close note empty and the ticket list carried nothing from the report. The list now carries `workDone` (corrective action, done-by people, report downtime) for closed tickets; the page reads it. Unknown hands-on time prints a dash, never 0.
  - A head's Duty roster and Escalation ladder person pickers were empty (they read the admin-only `/api/v1/people`, 403). They now read `/config`'s people, as the asset register already did (`settings-upkeep/people-lookup.ts`).
  - Monthly report machine links ("HC-02 HC300", code then model) opened "The engine has no page for this machine yet". The machine page now finds the machine whose code the printed text starts with (`machineOf`).
  - Floor report said "tap its group below" on a plant with no groups (the demo company); it now asks only for the machine.
- Handed to other threads: Desk "Hand to" and Done By lists offer operators and the TV board's person (Desk thread, after PR 1136); Monthly report doubled labels "Cell Cell B", "M M" (reports thread).
- Open, not fixed: a floor report sent just as the session ends is lost (the phone goes to sign-in, the report is not kept); see the thread's report for the rest.
- Tests: `apps/server/test/tickets-list-work-done.test.ts` (real raise, start, close with report, list), `machine/history-work-done.test.ts`, `settings-upkeep/people-lookup.test.ts`, `floor/no-groups-hint.test.ts`.
