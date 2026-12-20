# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-20 · **By:** project thread "Rebuild the Desk per Bhaven's review" · **Branch:** claude/project-thread-fjdzs1

## Bhaven's review, Desk rows (73–79, 86) — this PR: row 76

- Ticket page: "Last time on this machine" card under Actions while a breakdown or support call is open, worked or waiting (ADR 0200). Reads the machine's closed tickets and the previous one's detail; no route or table.
- Same-problem verdict: glossary terms of the two problems (`@uptimo/domain/glossary`), else longer words; half shared = repeat. Pure in `screens/v2/ticket/last-time.ts`, tests beside it.
- Seed `plan/desk-last-time-seed`: desk-order lists gain "Last time on", ticket coverage row, ADR 0200, RESERVED block 0200–0204.

## Still open (this thread)

- Batch 1 (rows 73, 74, 75, 78, 79): Desk drawn as the phone app (five bottom tabs, Mine home, report buttons at the top, plant settings out). Built on local branch `desk-b1`; waits for the review thread's menu batch to merge (nav.ts, shell-data.ts).
- Row 86 Fix Finder into the Desk (phone first); rows 77 and 80 a proposal for Bhaven.
- Not verified: the verdict on real Cosmos problem texts (staging check after merge).
