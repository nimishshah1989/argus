# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-20 · **By:** project thread "Rebuild the Desk per Bhaven's review" · **Branch:** claude/project-thread-fjdzs1

## Bhaven's review, Desk rows (73–79, 86) — this PR: row 86

- `/desk/fix`: the Fix Finder in the Desk, phone first (ADR 0202). Big search box, machine list, cards (problem, what was done, spares, who, repair time); this machine first, then the same type (category), then the rest. A card opens its breakdown.
- "Find a fix" on a ticket (beside Send on WhatsApp) while a breakdown or support call is open, worked or waiting, for `tickets.work`; fills the machine and the problem.
- `searchFixes` (domain, `analytics/fix-finder.ts`) reuses the Fix Finder figure's index and score; `GET /api/v1/analytics/fix-search` (one plant load per request, like Compare).
- Seed `plan/desk-fix-finder-seed`: desk-order gains "Find a fix", route count 279, registry gains `searchFixes`, ADR 0202, desk + ticket scope rows.
- Done before: row 76 "Last time on this machine" (PR 1017, ADR 0200).

## Still open (this thread)

- Batch 1 (rows 73, 74, 75, 78, 79): Desk as the phone app. Built on local branch `desk-b1`; waits for the review thread's menu batch (nav.ts, shell-data.ts). That batch also takes Fix Finder out of the Breakdowns menu.
- Rows 77 and 80 and the further row 86 ideas (voice search, "Use this fix", feedback, offline) wait for Bhaven.
- Not verified: search quality on real Cosmos problem texts (check after deploy).
