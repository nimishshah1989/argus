# Handoff — T3, the review of the PM lifecycle spine (PR 954, 14 Dec 2026)

**Thread:** "PM workflow" · **Branch:** claude/project-thread-8xzjd2 · **Plan-base:** the commit that carries this file (it edits ADR 0095).

## Done

- **A cell's shared supervisor phone gets production's notices.** A message is addressed to a person; identity's new `peopleOnSharedPhones` names the person chosen on a live sign-in of a shared login of that role and cell, and the PM notices add them to the personal supervisor logins and the plant head.
- **One PM job per machine.** `pm.generate`, a reschedule and the start of a planned date share one lock per plant (`lockPmSchedule`). A start takes over a PM job already open on the machine that no date holds, instead of raising a second.
- **A start from confirmed tells the people planned on the date**, as a lock does.
- **A date moved away and back to the same day is raised again** by the daily run: only a start since the date last changed its day counts.
- **The history carries the job and the people**: `ticketId`, `assignmentsBefore`, `assignmentsAfter`, `unassignedPersonIds`.
- **Two moves to one day at the same moment** answer the second with the day-taken 409 (a savepoint around the write), not a fault.
- **A person id in capitals** is the same person (the contract lowers it).
- **A date whose job ended while its listener failed** shows the job's own outcome as its stage, and a person's move settles it first.
- **Audit entries of one transaction keep the order they were written in** (`created_at` is the moment of the write).
- ADR 0095 states: production may name an earlier day; reading is not cut by cell; the person who makes a move is not told of it; who is reached on a shared phone. The glossary's "PM assignment" matches it.

## For the next threads

- **PM screens (frontend):** two findings of the review are true and were left, because PR 954 declares `Screens: none` and the loop guard refuses frontend files under it. (1) The service worker reads only `ticketId` from a push, so a planned PM message opens the desk; it should go by `kind`. (2) `apps/web/src/screens/v2/settings/jobs.ts` has no `pm.advance` entry, so the failed-jobs screen shows "Pm advance".
- **History contract:** `PmOccurrenceHistory` has four more fields; a fixture that builds one by hand must add them.
- **`audit_log` index:** the next migration that touches the table should add (`tenant_id`, `entity`, `entity_id`); this ticket may not add a migration.

## Blocked

Nothing.

## Unverified

- See ADR 0095, "Unverified": a shared phone is reached only while a person is chosen on it; the concurrent cases were tested with two transactions held open by the test, not under load; the trail read has no index of its own.
- The full `pnpm test` and the e2e suite were not run; the PM, audit, acting, notification and reply-contract tests were.
- Not deployed: nothing was pushed.
