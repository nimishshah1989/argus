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

- Kit `SpeakToFill` (`apps/web/src/ui/v2/speak-field.tsx`, `speech.ts`, `speak-convert.ts`): the button, the hint and the
  sheet. The browser recogniser follows Bhavin's method (restart on end, 6 s start watchdog, sentence rebuilt from all
  results). Strings in the new `speak.*` catalogue (English and Gujarati).
- Floor report step 3 has the mic (S27). The approved own-language text goes to `problemLang`, the English to `problem`;
  floor cards show the worker's words. No server change: the column and the contract field already existed.
- ADR 0105: the flow, the provider comparison (Sarvam picked; needs `SARVAM_API_KEY`), the learning loop and what is
  future work.
- Checks: 3,068 unit tests pass; gallery `floor-speak` 6 of 6 with a fake recogniser (Gujarati fills and saves, typed
  fallback, no-recogniser, blocked mic), `floor-order` and `floor-native` pass.

## Blocked

- `design/approved.json` for S27 still holds the 25 Nov hash. The wireframe changed (mic button, speak sheet), so its
  approval is void until Nimish approves: `loop approve S27-floor`, or his yes on the card in the thread. The session
  was not allowed to write the approval on his behalf.

## Next

- Server speech module: voice note upload, Sarvam provider behind an interface, `speech_note` table (migration 0040)
  for labelled pairs, corrections to glossary suggestions, stored terms and the backfill tool, mic on the close form.
- Unverified: real-phone recogniser spellings; `hi-IN` and `en-IN` on a device; the Gujarati interface strings need a
  native reader's check.
- The figures (Problem Analysis words table) do not read the glossary yet: they reproduce Bhavin's answer key, so
  that is a separate decision.
