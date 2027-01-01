# 0470 — The Desk's Fix Finder scores every typed word

**Date:** 1 Jan 2027 · **Status:** accepted · **Asked by:** coordinator, from the thread "Build Ask the manual"

## Context

The Desk's Fix Finder (`searchFixes`, ADR 0202) reuses the figure's search (`termsOf` / `hitsOf` in
`fix-finder.ts`, Guide section 27). There a word that no past case uses gets no weight, so it drops out of the
question. On the demo log, which has no "pallet" or "clamp", the question "pallet clamp alarm" was scored as "alarm"
alone and every "... alarm" ticket showed "100% match" (picture: `manuals-build/screens4/laptop-answer-english.png`).

The same search counts a swapped pair of letters as two edits, so "spindel" (a 7-letter word may differ by one)
missed every spindle case and answered through a rare neighbour ("spinder"), which then outscored the real fixes.

## Decision

Only on the Desk (`fix-search.ts`); the figure's frozen key query is untouched:

1. A typed word no past case uses weighs as much as the rarest word the log knows, `ln(1 + cases / fewest)`. It
   can match nothing, so it lowers every score alike. The problem-group bonus (+25%) applies only when every typed
   word is known, so a case can reach 100% only if it carries every typed word (or a synonym, prefix or typo of it).
   On the answer-key fixture "qzxv alarm" lists nothing and "spindle overload qzxv" lists the spindle fixes under
   60%; how far a given log drops depends on how common its known words are.
2. Before scoring, a typed word of 4+ letters the log does not use is replaced by the first spelling with two
   neighbouring letters swapped that the log does use ("spindel" → "spindle").

## Consequences

- Demo "pallet clamp alarm" style questions show alarm tickets at under 50%, or nothing, instead of 100%.
- Filler in another language typed in Latin letters ("ho gaya") also lowers scores of genuine matches (fixture:
  "spindle overload ho gaya" 74% → 55%); they still rank first. A Hindi/Gujarati filler-word list would fix that.
- The figure on Analytics (`FIX_FINDER_QUERY`) still follows the platform rule exactly.
