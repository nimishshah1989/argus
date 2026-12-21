# 0097 — A PM checklist has mandatory points and limits, and an out-of-limit reading can leave a follow-up task

Date: 14 Dec 2026 · Proposed in the thread "PM workflow" (T3); takes effect when the PR that adds it merges. It fills in what ADR 0082 left to the modules: "a machine plan with an empty checklist takes its category's".

## Context

- `pm_plan.checklist` is a list of points on the plan's row: a tick (`id`, `point`) or a reading (`id`, `point`, `metric`, `label`, unit `mm`). A category-level plan (no machine, a category) is the checklist of a machine type (ADR 0082). A PM job is a ticket on channel `pm`; its result is `breakdown_report.pm_report`.
- Before this decision nothing on a checklist was required. A PM could be closed with every point unticked, or marked done with no report at all. A reading was a number with nothing to judge it against, so a backlash three times the allowed value closed like any other.
- The rule of ADR 0082 was not built. A machine with a plan of its own and an empty list had no checklist, even when its machine type had one. The type's list reached only machines with no plan of their own.
- The settings resource for PM plans never wrote the checklist. A list came from the seed or not at all.
- Bhavin's tool (v0.9.0) was read for the plant's PM report form. The tool does not hold the form: the form is a printed PDF, and the tool reads back the QR code on it. What the tool holds is four uploaded reports, for three machine types. From them: a Turning Center form has 26 numbered points and 6 measurements at points 27 to 29, a Vertical Machining Center form has 38 points and 9 measurements at points 39 to 42, and a Vertical Turning Lathe form has 26 points and 5 measurements at points 27 to 29. It names 17 measurements (backlash, taper, run-out and the like), all in millimetres. It has no text for any point, no limit or standard value for any measurement, and no mark of a point being required.
- A follow-up task already exists: a close may leave a task behind, which becomes a child ticket (`ticket.parent_id`) with a line on the parent's history and a place on its Tasks tab. It was refused on a plain work request, which is what a PM job is.
- The table budget is full. This decision adds no table, no column and no migration.

## Decision

1. **A point may carry more, and old points stay valid.** A tick gains an optional `label` (its text, up to 200 characters) and an optional `mandatory`. A reading gains optional `mandatory`, `min` and `max`. `mandatory` absent means no. `min` and `max` are both inside the limits; either may be absent; `min` above `max` is refused. Every item stored before this still parses, unchanged.

2. **Units are a fixed list:** `mm`, `um`, `deg`, `bar`, `kg/cm2`, `degC`, `A`, `V`, `rpm`, `%`. The plant's form measures only millimetres, so nothing stored changes. The others are what a machine PM reads off a gauge, a clamp meter or a refractometer (air and hydraulic pressure, as plant gauges show it in bar or kg/cm2; temperature; motor current and voltage; spindle speed; coolant concentration; a run-out in microns; an angle). They are ASCII codes; how a screen prints them is the screen's.

3. **One checklist per job, resolved in one place.** The plant module's `pmChecklistFor` returns the list a job uses: the plan's own list when it has points, else the list of the active category-level plan for the machine's category (the one the plan resolver itself would take, the most recently updated), else none. The job's detail and its close both call it. The job still runs under the machine's own plan: its id, interval and dates are the machine plan's; only the list is borrowed.

4. **A mandatory point cannot be left out.** A close, and the late report, of a PM job is refused with 422 when a mandatory tick is in `undone` or a mandatory reading has no value. One refusal names every such point ("Point 3: Backlash X"). A close that stores no PM report (mark done, or a report the close would not store) is refused while the checklist has a mandatory point; with none it is allowed as before.

5. **The server says which readings are out of limit.** A value below `min` or above `max` puts the item's id in `pm_report.outOfLimit`. The key is left out when nothing is out. Whatever a client sends under that name is dropped.

6. **`followUp: true` on the PM report raises one follow-up task.** It is the existing follow-up task: a child ticket of the PM job, a work request of type "Pending task" on the same machine, written on the job's history and listed on its Tasks tab, in the same transaction as the close. Its problem text names the job, the machine and each out-of-limit reading with its value, unit and limits. It has no `task_reason`: the plant's reason list is the plant's own, and the text already says why. The stored report carries `followUpTicketId` and `followUpRef`; the reply carries `task`, as a close that leaves a task already does. `followUp: true` with nothing out of limit is refused with 422. Without `followUp` nothing is raised. `followUp` itself is never stored.

7. **The head and the admin edit the list.** `checklist` is a field of the PM plans settings resource, on create and on edit, as a whole list. Every id is used once and none is `meter`, the reserved key of the machine's meter reading. The audit line holds the list before and after.

8. **The plant's forms are data.** `apps/server/src/seed/pm-checklists.ts` holds the three machine types as the tool evidences them: numbered ticks without text, and the measurements at their points in millimetres. No limit, no mandatory mark and no text was made up. The plant module's seed function `upsertCategoryChecklists` writes each list on the type's category-level plan: it creates the plan when the type has none (title `<category> PM checklist`, 182 days, the plant's default of two PMs a year) and otherwise replaces only the list. It never reads or writes a machine's own plan.

## Rejected

- **A checklist template table.** ADR 0082 already decided the category-level plan is the template.
- **Copying the type's list onto every machine plan.** 125 copies to keep in step, and a change to the type's form would reach no machine.
- **Limits and mandatory marks made up for the demo.** A limit is a statement about a machine. A wrong one refuses a good PM or passes a bad one, and nobody could tell which values came from the plant.
- **Point texts written by us.** The same reason: the form is the plant's.
- **A separate link column or a new channel for the follow-up.** The follow-up task and its parent link exist, with their screens. A second mechanism would give a job two lists of what was left behind.
- **Raising the follow-up without being asked.** A reading just outside its limit may have been set right during the same PM. The technician is there and decides; the report records the reading either way.
- **Refusing a close whose reading is out of limit.** The PM was done. What it found is a result, not a reason to keep the job open.
- **Free-text units.** "MM", "mm." and "m.m" would be three units in every later figure.
- **Trusting `outOfLimit` from the phone.** The phone may hold an older checklist than the server.

## Consequences

- The three type plans are active category-level plans. A machine of such a type with no plan of its own is now covered by the type's plan, so `pm.generate` owes it a PM 182 days after the plan was written. On Cosmos the workbook gives 125 machines a plan of their own, so this reaches only a machine of these three types that has none.
- `insertMissingPmPlans` (the workbook top-up) counts a machine as planned when its category has a plan. The importer must therefore write the machine plans first and the type checklists after, or the top-up skips those machines.
- A second run of `upsertCategoryChecklists` puts the file's list back on a category plan whose points were edited in Settings. Limits and mandatory marks meant to last belong in the data file, or on a machine's own plan.
- Until the plant gives its form's texts and limits, a PM on these machines shows "Point 1" to "Point 26" and judges no reading. The rules are in place; the data is the plant's to give, through Settings or the data file.
- The web form for PM plans does not send `checklist`, so it drops nothing; it also cannot edit it yet. The close screen does not yet send `followUp`, show a mandatory mark or show a limit. Those are screens for another ticket.
- The follow-up task of a PM job counts in the pending-task figures like any other follow-up task, with an empty reason.
- The insights and the workbook export that read a plan's reading items still read the plan's own list, not the resolved one.

## Unverified

- The plant's PM report form itself was not seen, only the four reports the tool holds. A type's count of points is taken from one or two reports. Types with no uploaded report (Turnmill, Horizontal Machining Center, the grinders and others) have no list.
- Whether the tool's VC-6 report is real: its measurements run 0.01, 0.02, 0.03 and so on, which reads like a trial entry. The other report of the same type agrees with it on the points and the measurement names, which is all that was taken.
- The names of the three categories were taken from the tool's machine master. They were not compared with `machine.category` on staging.
- No screen was built or changed, so nothing was checked in a browser.
- The full `pnpm test` and the e2e suite were not run; only the PM tests and the tests near the changed files.
