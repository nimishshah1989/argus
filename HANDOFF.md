# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-21 · **By:** project thread "Make every page load under a second" · **Branch:** claude/project-thread-p8zmn9

## This PR: drill-downs and the morning figures read (speed, part 3)

- Cosmos CloudWatch, 16-21 Dec (24,442 API requests): overall server p99 0.30 s; `/analytics/drill` 5-7 s on every call; figures 7-17 s on the first read each morning; action-center p99 1.2 s; insights up to 3.8 s. Six drills at once held every other request (emergencies/active 15 ms -> 5.5 s).
- Drill: `loadDrillData` (load.ts) reads only the asked machines, moves or tickets by primary key (`machinesForEngine`, `movesForEngine`, `ticketsForEngine` take optional ids), mapped as `loadEngineData` maps them. Before: whole plant per call.
- Daily warm (jobs.ts) also keeps the run for `priorDate(today)` (30 days back), which Today's change reads; that date was a cold miss computed inside the API each morning. `COMPARE_DAYS`/`priorDate` moved to `@uptimo/shared/analytics` (web re-exports).

## Done before (same thread)

- PR 1040: figures reply text cached per kept run + ETag/304. PR 1042: lazy pages (main script 383 -> 168 KB gzip), domain sideEffects false, figures refetch 5 min.

## Next

- Action center and insights outliers; RDS db.t4g.micro at 86 MB free (upsize is Nimish's call); re-measure per-route p99 after a day of use (Mac, profile argus-demo -> UptimoSetup role).
