# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2027-01-01 · **By:** project thread "Plan tasks not linked to machines" · **Branch:** claude/project-thread-jyn9kf

## This PR: plant tasks with a calendar repeat (ADR 0450, migration 0180, screen S92)

- Nimish 1 Jan: tasks not tied to machines (kaizen, tooling, cleaning, 5S, safety), one-off or repeating "like a
  calendar", optional checklist, assigned, closed, audit trail, NOT in analytics. S92 approved 10:10Z (card).
- A task = work request (`general`, `WR-`) on channel `task`; repeats on `task_series`, nightly `tasks.raise` 00:20 UTC.
- Who: the assigned person of any role works that one task (plant-task-owner.ts); no new rights on breakdown/PM.
- Late = still open past its day or past today's "Finish by" time (plant clock, `plantClock`).
- Screens: New task (Desk head-row action) `/desk/tasks/new`; tasks inside the Desk Work card (chips, Late, category,
  repeat mark); Plant tasks page `/desk/tasks` + Excel; Today's tasks on Floor My complaints and Desk Mine (checklist,
  typed or spoken note, photo, Done; shared phone records the Change person choice); checklist card on the ticket;
  Settings > Lists > Task categories.
- Analytics: `NOT_A_TASK` filters engine, insights, Work Flow; figure hashes unchanged after closing tasks (walked).
- Seed: plan/plant-tasks-seed 29d20d2 (scope notes, wireframe, approval, model test).

## Not done / next

- Wire `setTaskLeave` to the leave module's `onLeave` once leave merges.
- "Checked by" step: add 'task' to REQUEST_KINDS (approval-steps.ts).
- A real spoken note was not recorded in the sandbox (typed notes tested; Speak uses the existing voice service).
- Desk "Tasks (0)" (breakdown follow-ups) vs "Plant tasks" may confuse; watch for Nimish's view.
- A one-off task dated more than 60 days after it was made shows no checklist card on its ticket page (the page reads the task list around the raise day); the Plant tasks page and the Floor still show it.
- Task category is not checked against Settings > Lists on save (an unknown code shows as typed).
- Merges are on hold while the demo account is blocked (deploy releases Cosmos only after demo). Never stop, resize or replace the Cosmos server.
