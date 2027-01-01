# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2027-01-01 · **By:** project thread "Fix misleading Fix Finder match scores" · **Branch:** claude/project-thread-p2amxr

## This PR: Fix Finder ignores Hinglish filler (ADR 0471), follow-up to PR 1359 (ADR 0470, merged)

- `packages/domain/src/analytics/fix-search.ts` drops a fixed list of Latin-letter Hindi/Gujarati filler words
  ("ho gaya", "thay che", "nahi", "nathi") from the question before scoring. State words ("band", "chalu") stay.
- Why: since ADR 0470 every typed word counts, so filler lowered real matches (74% -> 55% on the fixture), and
  "ho", "che", "ma" also occur in past tickets.
- Analytics Fix Finder figure untouched.
- Seed: plan/fix-finder-filler-seed 187541c (ADR 0471, RESERVED row FixScore, 4 new tests in fix-search.test.ts).

## Not done / next

- The filler list is fixed in code; not checked against the real Cosmos log (demo is down).
- Merges are on hold while the demo account is blocked unless DEMO_DOWN (ADR 0461) is set. Never stop, resize or replace the Cosmos server.
