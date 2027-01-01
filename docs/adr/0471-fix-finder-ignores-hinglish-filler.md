# 0471 — The Desk's Fix Finder ignores Hindi and Gujarati filler words

**Date:** 1 Jan 2027 · **Status:** accepted · **Follows:** ADR 0470 · **Asked by:** coordinator (Cosmos technicians type this way)

## Context

ADR 0470 made every typed word count. Technicians on Cosmos type Hindi and Gujarati in Latin letters ("spindle
overload ho gaya", "coolant leak thay che"). Those words now lowered real matches (fixture: 74% → 55%), and some of
them ("ho", "che", "ma") also appear in past tickets, so they could match unrelated cases.

## Decision

`fix-search.ts` drops a fixed list of Latin-letter Hindi and Gujarati filler words (auxiliaries, pronouns,
postpositions, negations such as "nahi"/"nathi") from the question before scoring. Words that describe a machine
state ("band", "chalu") are kept. The Analytics figure's stop words are unchanged.

## Consequences

- "spindle overload ho gaya" scores exactly as "spindle overload"; filler alone finds nothing.
- The list is fixed in code; a word missing from it still lowers scores as in ADR 0470. Devanagari and Gujarati
  script are already ignored by the tokenizer.
