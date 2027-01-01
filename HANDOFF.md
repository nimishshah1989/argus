# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2027-01-01 · **By:** project thread "Fix misleading Fix Finder match scores" · **Branch:** claude/project-thread-p2amxr

## This PR: honest match scores in the Desk's Fix Finder (ADR 0470)

- Cause (confirmed in code): `hitsOf` in `fix-finder.ts` scores only terms with idf > 0, so a typed word no past case
  uses dropped out; demo "pallet clamp alarm" was scored as "alarm" and every alarm ticket showed 100%.
- Fix, Desk only (`packages/domain/src/analytics/fix-search.ts`): such a word weighs as the rarest known word,
  lowering every score alike; the group bonus needs every word known, so with an unknown word, cases that relied on it drop in rank or out of the list.
- Also: swapped-letter slips ("spindel") are put right before scoring; before, "spindel overlod" listed one unrelated
  case ("z axis noise") at 40% and hid every spindle fix. `stemWord` is now exported from `fix-finder.ts` (no logic change).
- The Analytics Fix Finder figure (frozen key query) is untouched; its tests pass.
- Seed: plan/fix-match-scores-seed b41685d (ADR 0470, RESERVED row FixScore, 4 new tests in fix-search.test.ts).

## Not done / next

- Latin-letter Hindi/Gujarati filler ("ho gaya") now lowers real matches (74% -> 55% in the fixture); a filler list would fix it.
- Not checked against the real Cosmos log or the demo (demo is down); checked on the answer-key fixture only.
- Merges are on hold while the demo account is blocked unless DEMO_DOWN (ADR 0461) is set. Never stop, resize or replace the Cosmos server.
