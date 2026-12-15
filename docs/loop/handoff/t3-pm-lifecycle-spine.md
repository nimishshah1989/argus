# Handoff — T3, the PM occurrence lifecycle spine (14 Dec 2026)

**Thread:** "PM workflow" · **Branch:** wt/spine · **Plan-base:** the first commit on the branch (ADR 0095 and the route count of `apps/server/test/reply-contract.test.ts`).

## Done

- ADR 0095: the allowed moves of a planned PM date, who makes them, and what was rejected.
- `packages/domain/src/pm-lifecycle.ts` (the package's `./pm-lifecycle` entry): the pure rule, the derived stage and the four "who may act" functions. The domain's root API is frozen by `registry.test.ts`, so the rule is not exported from the root.
- `packages/shared/src/pm-occurrence.ts` (contracts, the `pm_notice_days` setting, the job payload) and `packages/shared/src/roster-port.ts` (`RosterAvailabilityPort`, `PmBlocksPort`).
- `apps/server/src/modules/pm/`: SQL for `pm_occurrence` and `pm_assignment`, the routes under `/api/v1/pm/occurrences`, the daily `pm.advance` job, the notices, and the ticket listener that makes a date done when its job closes.
- `pm.generate` takes `scheduledElsewhere` and skips a machine with an open planned date; `apps/server/src/index.ts` passes the PM module's answer and starts `pm.advance`.
- Small published reads the module needed: `audit.trail` (ops), `pmPlansByIds` (plant), `pmTicketFacts` (tickets), a cell argument on `peopleWithRole` (identity).
- Six notification kinds (`pm.notice`, `pm.confirmed`, `pm.date_proposed`, `pm.moved`, `pm.assigned`, `pm.unconfirmed`), the audit area `pm_occurrence`, the job label `jobs.kind.pm.advance` in English and Gujarati.

## For the next threads

- **Planner (T4):** implement `RosterAvailabilityPort` and pass it to `setRosterAvailability` where the modules are registered; read `pmBlocks` from `modules/pm/index.ts`. Until then everyone is free.
- **PM screens:** the list reply carries `today` and `noticeDays`; `stage` is derived (`assigned`, `in_progress`). The failed-jobs screen does not map `pm.advance` to its label yet (`apps/web/src/screens/v2/settings/jobs.ts`): that file is frontend and was left alone.
- **Importer:** write rows with `source = 'plan'` in state `proposed`; the daily run does the rest. The table's unique key is plan, machine and day, whatever the state.
- **Access map (ADR 0130):** the four functions at the end of `pm-lifecycle.ts` are the only role rules of this module.
- **Route count:** `reply-contract.test.ts` now expects 172. A thread that adds routes in parallel will conflict on that number.

## Blocked

Nothing.

## Unverified

- See ADR 0095, "Unverified": the roster port is a stub; one time zone; a confirmed but never locked date gets no message on its day; an older open PM job is not linked to a date; nothing load-tested.
- The full `pnpm test` and the e2e suite were not run; only the PM tests and the tests near the changed files.
- Not deployed: nothing was pushed.
