# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2027-01-01 · **By:** project thread "Plan tasks not linked to machines" · **Branch:** claude/project-thread-jyn9kf

## This PR: plant tasks with a calendar repeat, server side (ADR 0450, migration 0180)

- Nimish 1 Jan 08:21Z/08:28Z: tasks not tied to machines (kaizen, tooling, cleaning), one-off or repeating "like a
  calendar", assigned, closed, audit trail, NOT in analytics.
- A task = work request (kind `general`, `WR-`) on the new channel `task`. Repeat on `task_series`; nightly job
  `tasks.raise` (00:20 UTC) raises each day's ticket once (unique series+day). Edit/stop: "this one only" takes the
  day out of the rule (and raises it changed); "this and all future ones" splits the series (`split_from_id`).
- Leave: port `setTaskLeave` (tickets/plant-task-ports.ts), unwired until the leave module merges; wire it to
  leave's `onLeave(tx, tenantId, personIds, day)` in apps/server/src/index.ts then.
- Analytics: `NOT_A_TASK` in tickets/repo/analytics.ts filters the engine, insights and Work Flow reads.
- Routes: /api/v1/plant-tasks (GET list ?from&to, POST), /series/:id (GET, PUT), /series/:id/stop, /:id/checklist.
- Close of a task: every checklist point answered; a photo if `needsPhoto`.
- Seed: plan/plant-tasks-seed (migration, ADR, RESERVED row, tests and the two route-count pins).

## Not done yet
- Screens (Desk New task + task list, Floor My work, Settings list `task_category`): need Nimish's approval of
  pictures from the running app (new screen id) before they merge.
- "Checked by" sign-off (`needsCheck`) waits on the leave thread's shared approval steps (REQUEST_KINDS + 'task').
- Tasks are done by maintenance logins (tickets.work); operator-owned tasks (cleaning by operators) not yet.
- Task time is not in Work Flow's day view (left out with all task figures).

## Blocked
- Nothing. No merge on 1 Jan (Cosmos training day).
