# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-21 · **By:** project thread "Make every page load under a second" · **Branch:** plan/response-repair-join

## This PR: Today's response/repair read back from ~1 s to milliseconds

- Load-test re-run on 4bf68ed2 (21 Dec): Today p99 484 → 1,097 ms at 26 users, 2,436 at 78. Cause:
  `GET /analytics/response-repair` (PR 1086) found each ticket's first report's shift with a subquery per ticket;
  `breakdown_report` has no ticket index, so each one scanned every report (EXPLAIN: 772 ms + 128 ms JIT).
- Now `responseRepairRows` (tickets/repo/workflow.ts) joins each ticket's first report from one `DISTINCT ON` pass.
- Local Cosmos-sized plant (`pnpm load:plant`): 2,096 ms → 20 ms; per-ticket shift identical on all 6,431 tickets.
- No migration: the join needs no index. New test `response-repair-first-shift.test.ts` pins the first-report shift.

## Next

- Speed thread: PR 1100 (figures in parts), Breakdowns phone score, Cosmos per-page p99 check 22 Dec 11:30 IST.
