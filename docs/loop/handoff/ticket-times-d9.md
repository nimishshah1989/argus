# Handoff: Bhaven's note D9, follow-up tasks on the floor phone

- List rows carry `followUps` (shared `followUpSchema`): one read per page (`tasks.followUpsByParent`, `repo/tasks.followUpRowsOf`). Operator and board logins never get a task marked internal.
- "Internal" is stored on the parent's `task` event payload (`internal: true`); no migration. The close forms' Follow-up task block asks "Who sees this task" (production, or keep internal).
- Floor phone My complaints: pill plus "Task pending · N days" / "Task completed · date" (`floor/lists-adapter.ts`, `ListsView.tsx`, `floor-tasks.css`).
- Stacked on PR 1143 (D10 task clock); after 1143 merges, merge main in.
- Next: PR 1154 (D11, production approves a finished task) must skip internal tasks once this merges.
- Tested: tsc, eslint, server task-floor test, web vitest for the floor adapter; local demo screenshots in /mnt/project-files/ticket-times/.
