# Handoff: voice entry in Gujarati and Hindi (thread "Add voice entry in Gujarati", 14 Dec 2026)

Spec: Bhavin's phone app, "Speak in Gujarati" on the problem step (`docs/discovery/bhavin-v3/voice.js`, and
`maint.html`/`floor.html` inside his v10.5.6 HTML). Nimish, 14 Dec: follow his flow, in our design language, and improve.

## Done

- `packages/domain/src/glossary/` (`@uptimo/domain/glossary`): `normaliseText` returns the original text untouched,
  the normalised sentence and the distinct terms; `transliterate` reads Gujarati and Devanagari script into English
  letters by a rule table (no service); `buildGlossary` adds a plant's `glossary_term` rows to the built-in table (the
  built-in table wins a clash); `suggestSpellings` proposes near-spellings and applies nothing.
- Measured on the 14 Dec export's problem and action text (3,259 cells, not in the repo): 188 variant spellings fold,
  1,039 occurrences. 30 words are suggested; about a third are wrong ("took" for "tool", "note" for "not"), which is
  why a suggestion needs a person's yes.

## Blocked

Nothing.

## Next

- Kit "speak to fill" input, the mic on the floor and close forms, server storage of the terms, the backfill tool.
- Unverified: how Chrome's recogniser spells English loan words in Gujarati on a real phone. The table holds Bhavin's
  58 observed spellings and my own readings; a wrong reading is fixed by adding a glossary row, not by code.
- The figures (Problem Analysis words table) do not read the glossary yet: they reproduce Bhavin's answer key, so
  that is a separate decision.
