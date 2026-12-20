# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-20 · **By:** project thread "Rebuild the Desk per Bhaven's review" · **Branch:** claude/project-thread-fjdzs1

## This PR: CI health, migration-runner fault-injection test timeout

- `packages/db/test/migration-runner.test.ts` "fault injection before every ledger write" builds one database per migration and runs every migration before it (quadratic). At 31 migrations it crossed its 120 s budget in CI: api (2/5) failed on PR 1033 and on main at 1604db0 (passes alone locally in ~33 s).
- Seed `plan/migration-runner-timeout-seed` gives it 300 s, the budget of the partial-migration sweep beside it. No assertion changed.
- Later: if migrations keep growing, the test could share one database per prefix instead of rebuilding from scratch.

## Desk thread, Bhaven's batches 7 and 10: all merged and live

- Rows 67 (1025), 72/70 (1026), 54/55/69/71/58 (1028), 52/57 (1029), 56 (1030), 83/53 (1031), 51 (1033, 1604db0; Cosmos + demo health = 1604db0).

## Open, for Nimish / Bhaven

- Work flow "sort by hours" (clashes with ADR 0110 §4); row 72 fault-code Specialization; old log's Delete, Import from PDF, Support requests tab; rows 77 and 80 wait for Bhaven.

## Next

- The review thread's PRs (machine page 6a/6b/6c, explorer) go on main one at a time.
