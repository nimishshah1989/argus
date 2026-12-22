# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-22 · **By:** project thread "Fix everything in Bhaven's review notes" · **Branch:** claude/project-thread-n6xplc

## This PR: usual-shift loader matches short names (issue 1018, no ADR)

- PR 1086 (rows 17, 19, 35, 57, 66, 77, 80) merged 21 Dec (3bb98d4a), live on Cosmos + demo.
- `pnpm team:shifts` dry run on Cosmos 22 Dec ~01:30Z matched 1 of 13: the export writes "first name + initial", the
  plant's people (on-roll list, PR 1088) carry full names. `matchPeople` in apps/server/src/seed/team-shifts.ts now
  also matches first word + initials in any word order; two matches stay ambiguous unless one is active.
- AWS on Nimish's Mac: `aws login --profile argus-demo`, pick account 6633-2727-3760 (uptimo-prod hops from it).

## Next

- Dry run again from this branch via RC, then snapshot uptimo-before-usual-shifts-2026-12-22 and apply after merge.
- Bhaven: notes promised on rows 29, 36, 38, 44, 53, 59, 67, 69; hrs vs min facts VC-38 2 Mar, VC-11 4 Apr.
