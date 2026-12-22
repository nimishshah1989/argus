# Handoff: production's OK on a done follow-up task (Bhaven D11)

- Cause (D11 "no approval request appeared"): `asksSignoff` asked production only on a breakdown closed with a report; a task is general work closed as `done`, so nobody was asked, and accountability never loaded a sign-off for a ticket with a parent.
- Fix: `asksSignoff(ticket, kind, isTask)` asks when a task is done (not on `no_report`). The same handback command answers it. The breakdown's reporter may answer (`raisedParentOf` in tickets/handback.ts, plus the cell rule). `?raisedBy=` (My complaints) also returns tasks left behind my complaints once they asked. Accountability reads a task's sign-off with no clock (`policyFor` in sla.ts), so no escalation or timeout on tasks.
- Floor card words for a task: "Follow-up task · WR-…", "Is this task done?", "Yes, it is done" / "Not done" (tasks.* keys). Breakdown's Follow-up tasks card: `TaskRow.production` (waiting / confirmed / disputed, by, at).
- Machine state: the task is closed when done, so the machine has no open ticket while the OK waits (test).
- After D9 merges: a task kept internal ("Maintenance only") must not ask production. Add that to `asksSignoff`'s caller (the internal flag sits in the parent's task event).
- Screenshots: /mnt/project-files/ticket-times/task-approval-floor.png, task-approval-breakdown.png.
- Tested: apps/server/test/task-approval.test.ts (4), handback, follow-up-tasks, signoff-board, sla, escalation, reply-contract, tickets; domain task-signoff.test.ts; web floor + ticket; typecheck, eslint.
- A task maintenance kept internal (D9) asks production for nothing when done: `keptInternal` on the close command, read by `repo/tasks.isInternalTask` (test: task-approval-internal.test.ts).
