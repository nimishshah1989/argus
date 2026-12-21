# Handoff — T3, the PM checklist: mandatory points, limits and the follow-up task (14 Dec 2026)

**Thread:** "PM workflow" · **Branch:** wt/checklist · **Plan-base:** the first commit on the branch (ADR 0097). No existing test was changed.

## Done

- ADR 0097: what a checklist point may carry, which list a job uses, what a close refuses, and how an out-of-limit reading leaves a follow-up task.
- `packages/shared/src/pm.ts`: a tick takes `label` and `mandatory`; a reading takes `mandatory`, `min`, `max` and a unit of `PM_READING_UNITS`; `pmChecklistSchema` is the whole list as Settings writes it. `pmReportSchema` takes `followUp` (request only), `outOfLimit`, `followUpTicketId` and `followUpRef`. Old items and old reports parse unchanged.
- `packages/domain/src/pm-checklist.ts` (the package's `./pm-checklist` entry): the pure rules and the words of the follow-up task.
- Plant module: `pmChecklistFor` (published in `index.ts`) resolves the list a job uses; `upsertCategoryChecklists` (published in `seed.ts`) writes a machine type's list on its category-level plan; the PM plans settings resource reads and writes `checklist`.
- Tickets module: the job's detail and the close both use `pmChecklistFor`. `pm-report.ts` builds the stored report (it was the lower half of `pm-close.ts`). `leaveTask` in `task-raise.ts` (split from `tasks.ts`) is the one way a task is left, used by a close's `task` and by the PM follow-up.
- `apps/server/src/seed/pm-checklists.ts`: the three machine types Bhavin's tool evidences (Turning Center, Vertical Machining Center, Vertical Turning Lathe).
- Four glossary terms: PM checklist, Mandatory point, Out of limit, Follow-up task.

## For the next threads

- **Importer (T7 / Load):** call `upsertCategoryChecklists(client, tenantId, PM_CHECKLISTS)` inside the tenant transaction, **after** the machine plans are written. `insertMissingPmPlans` counts a machine as planned when its category has a plan, so the other order skips those machines. A second run changes nothing; it does put the file's list back over a category plan edited in Settings.
- **The plant's form:** the tool holds no point texts, no limits and no mandatory marks. When the PDF form is on file, the texts and any limits go into `pm-checklists.ts` (or are typed in Settings once there is a screen), and the lists for the other machine types are added.
- **PM screens:** the close screen can send `report.pmReport.followUp: true`; the reply carries `task: { id, ref }` and the stored report `outOfLimit`, `followUpTicketId`, `followUpRef`. A refusal for mandatory points is a 422 with field `undone`, `readings` or `report.pmReport` and a message that names every point. `pmPlan.checklist` on the job's detail is already the resolved list, with `label`, `mandatory`, `min`, `max`.
- **Settings screen:** `PUT /api/v1/settings/pm-plans/:id` takes `checklist` as a whole list. The web form sends no `checklist` today, so it drops nothing and edits nothing.
- **Insights and export:** `pmPlansForInsights` and the workbook's PM sheets still read a plan's own list, not the resolved one.

## Blocked

Nothing.

## Unverified

- See ADR 0097, "Unverified": the form itself was not seen; the point counts come from four reports; the category names were not compared with staging.
- The full `pnpm test` and the e2e suite were not run; only the PM tests and the tests near the changed files.
- Not deployed: nothing was pushed.
