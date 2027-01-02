# 0474 — Manual search tells axes apart and reads shop-floor words in Gujarati and Hindi letters

Date: 2 Jan 2027 · Decided by: the project coordinator (project thread, 2 Jan 2027 13:45 UTC: "start the 'X axis servo'
and spindle-oil search fix now"), following Nimish's standing ask "finish everything and get it live on cosmos".
Builds on ADR 0166.

## Context

Two searches on the live FMH-500 Troubleshooting manual went wrong:

- "X axis servo" brought rows of other axes first. One maker's alarm rows often differ only by the axis letter, and
  neither word search nor meaning search weighs a single letter: word search drops one-letter words, and the meaning
  vectors rank "X AXIS ..." and "Y AXIS ..." rows almost alike.
- A Gujarati question, "spindle oil level shows low" written in Gujarati letters, missed the lubricant-level alarm.
  Word search reads Latin letters only, so a Gujarati or Devanagari question is searched by meaning alone. Measured
  locally with the same BGE-M3 model and made-up rows: every row scored between 0.38 and 0.55, with the spindle rows
  above the lubricant row. Meaning alone cannot tell them apart.

## Decision

1. **When a question names exactly one axis** ("X axis", "axis X", "X-axis", "X अक्ष", "X ધરી"; "X axis and Y" names two), rows that name only
   other axes move after the rest. Nothing is dropped, and rows found by a code the question names stay where they
   are. The reordering happens before the list is cut to the passages shown, so the right axis can come up from below.
2. **Shop-floor words in Gujarati and Devanagari letters** (spindle, oil, level, low, servo, axis, alarm, pallet and
   about 30 more), and a few Hinglish words (tel, zyada, awaz), add their English word to the question for word search
   and for the plant's word pairs. The question itself, its meaning vector and the answer language do not change.
   "kam" is left out in Latin letters because it also means "work" ("kam nahi kar raha"). A word with a Gujarati
   ending stuck on ("સ્પિન્ડલનું") counts only for the usual endings (નું, ની, નો, ના, નાં, માં, થી, ને), so a longer word
   that merely starts the same way does not. The English words go before the question, so a long question cannot
   push them past the 24-word limit.
3. The list lives in code (`apps/server/src/modules/ai/manuals/loanwords.ts`) because it is the same for every plant.
   Plant-specific words ("spindle oil" meaning the lubricant tank) stay in the plant's word pairs on the manual's page.

## Rejected

- A translation call (Sarvam) before every search: slower, costs per question, and sends the question out before
  anything is found. The answer step already translates.
- Dropping other-axis rows: a wrong-axis row can still hold the nearest help, and it would hide rows that list
  several axes in a way the pattern misreads.
- Lowering the meaning floor (0.45): it would let unrelated questions through; set only by a new run of the test set.

## Consequences

- Gujarati and Hindi questions that use these words now reach the word search, and match the plant's word pairs.
- A misspelling not in the list still goes by meaning only. New spellings are added to the list with a test.
