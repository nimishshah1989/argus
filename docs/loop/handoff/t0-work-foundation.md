# Handoff — T0, the data model foundation (14 Dec 2026)

**Thread:** "Lay the data model foundation" · **Branch:** claude/project-thread-tpoka0

## Done

- `docs/loop/RESERVED.md` merged first (PR 938): migration and ADR number blocks for thirteen threads.
- Migration `0017_work_foundation.sql` and its revert: eleven tables (`spare`, `spare_issue`, `pm_occurrence`, `pm_assignment`, `position`, `placement`, `plan_snapshot`, `thread`, `message`, `thread_member`, `dashboard`), eight planner columns on `person`, `file.message_id`, file kind `document`, Hindi glossary directions, and an erasure trigger for the planner columns and message bodies.
- ADR 0082 (the model; D17's budget is now 51, its rule stands) and ADR 0083 (Nimish, 14 Dec: Bhavin's tool is the spec for new screens).
- `packages/shared/src/work-model.ts`: every CHECK list and JSON column shape; `tools/work-model-contract.test.ts` ties it to the migration.
- `apps/server/src/modules/manifest.ts`: five new modules own the tables (`spares`, `pm`, `roster`, `conversation`, `dashboards`).
- Tests: `packages/db/test/work-foundation.test.ts` (tenancy, cross-plant links, constraints, erasure, revert and re-apply as the non-superuser owner); the isolation test's table list; the runner test's artifact check.

## For the build threads

- Read ADR 0082 before writing SQL. Several tables in the briefs do not exist on purpose: aliases and stock are columns on `spare`; a checklist per machine type is the category-level `pm_plan`; PM results are `breakdown_report.pm_report`; production shifts are the `roster_shifts` setting; a room is a `thread` of kind `room`; an attachment is `file.message_id`; a read marker is `thread_member.last_read_seq`; a dashboard's cards are `dashboard.items`.
- The cards table is `dashboard`, not `board` ("board" is the TV live board and a sign-in role).
- The app role cannot delete a `spare`, `spare_issue`, `pm_occurrence`, `position`, `thread` or `message`.
- `message.seq` and `thread.last_seq`: take the number under a row lock on the thread, as tickets do with `last_event_seq`.
- Reverting 0015 or 0013 now needs 0017 reverted first.
- `spare.aliases` is cleaned by a trigger (trimmed, lower case, no repeats): search with the typed spelling trimmed and lower-cased. A stock batch needs a stock figure; a hand-keyed figure may have no batch.
- `message.payload` and `plan_snapshot.summary` have no shared shape yet: the thread that writes one adds its schema to `work-model.ts`.
- Open review point on ADR 0083: CI cannot tell an approval recorded on Nimish's behalf from his own. Left for him to decide whether to add a check.

## Unverified

- The SAP stock file has not been seen; one stock figure per spare is an assumption.
- The planner shape comes from dummy data and screen captures of Manpower Planner v0.9.0.
- Nothing was load-tested, and nothing was applied to staging by hand: the deploy applies 0017 on merge.
