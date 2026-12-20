# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-20 · **By:** project thread "Rebuild the Desk per Bhaven's review" · **Branch:** claude/project-thread-fjdzs1

## Bhaven's review, Team rows (67, 69–72) — this PR (1025): row 67

- `roster_shifts` shifts take an optional `rotates` flag (missing = true). `ShiftSpan.rotates`, `rotatingSpans()` in `packages/domain/src/roster/board.ts`.
- `rotate()` turns only rotating shifts; people in a non-rotating shift stay (counted in `fixed`). Handover and `peopleLastShift` read rotating shifts only.
- Planner > Settings: "Add the General shift" (G, 09:00–17:30, a guess) and "Rotates with the others" per shift; starting shifts include General.
- Words in namespace `team-review` (`teamReview.*`); the review thread owns `review.*`.
- Seed `plan/team-general-shift-seed`: ADR 0203, planner scope row.

## Still open (this thread)

- Row 72 (Manpower page as old a4), rows 69–71 (Work flow under Team, a person's work flow): next PRs. Then batch 7 (rows 51–58, 83), agreed with the review thread.
- Desk rows 77 and 80 wait for Bhaven.
- Not verified: Cosmos's real General shift hours.
