# Handoff: Bhaven's note D10, the task clock

- Start on a follow-up task (ticket with parentId) opens a sheet: "Is the machine stopped during this work?" Yes/No → `start` body `machineStopped`, stored on the start event payload and returned on the event.
- Close of a task without `taskDownMin` computes it in the domain (`close.ts` `clockedDownMin`): first start/pickup to finish, pauses inside, 0 when the machine ran, unset when the start never answered. Cap 1440.
- Web: `actions/taskSheets.tsx` (StartTaskSheet, TaskDoneSheet with the close screen's FinishTime). A task started before this change keeps the typed minutes box.
- Parent breakdown: "Follow-up downtime" fact, the sum of its tasks' minutes (`components/taskClock.ts`).
- Not done: follow-up downtime in MTTR / machine downtime charts (Bhaven to decide). D9 (floor phone tasks) is the next PR; D11 production approval of a done task after it.
- Tested: domain + server (task-clock tests, follow-up-tasks, reply-contract), web vitest, tsc, eslint, local demo screenshots in /mnt/project-files/ticket-times/.
