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

- Server voice notes (`apps/server/src/modules/ai/speech/`): `GET /speech`, `POST /speech/notes` (the recording as
  the body), `POST /speech/approved`, `GET /speech/learned`. Sarvam `saaras:v4` behind `SpeechProvider`. Gates: key,
  the plant's `speech.consent` setting, a daily limit (`SPEECH_DAILY_NOTES`). No key, no consent or the service
  failing answers 503; the daily limit used up answers 429. Either way the phone uses its own recogniser. A slot is
  taken before the service is called, so a failed or empty call counts too. No fake transcription outside tests.
- Storage without a new table: the pair is an `ai_suggestion` row (feature `transcription`), a kept recording is a
  `file` row of kind `voice` (migration 0040), emptied after 90 days by the nightly `speech.purge`.
- Learning loop, part built: `corrections()` in the domain glossary counts the words workers change; they are sent to
  Sarvam as key terms with the plant's glossary words, and listed by `GET /speech/learned` with the share of notes
  approved unchanged.
- The kit sheet records a voice note when the server path is on (`voice-note.ts`, `speak-state.ts`), and falls back
  to the phone's recogniser after one failed note.

## Blocked

- `design/approved.json` for S27 still holds the 25 Nov hash. The wireframe changed (mic button, speak sheet), so its
  approval is void until Nimish approves: `loop approve S27-floor`, or his yes on the card in the thread. The session
  was not allowed to write the approval on his behalf.

## Next

- To switch the server path on: set `SARVAM_API_KEY` on the server, and insert the plant's `speech.consent` setting
  (`{status, signedOn, keepAudio}`) once the plant has signed. Nothing was called against Sarvam: there is no key, so
  the real request and its accuracy are untested.
- Not built: a screen for the learned corrections (the route exists), fine-tuning on kept recordings, normalised
  terms stored on tickets with the backfill tool, the mic on the maintenance close form (S29).
- Unverified: real-phone recogniser spellings; `hi-IN` and `en-IN` on a device; the Gujarati interface strings need a
  native reader's check.
- The figures (Problem Analysis words table) do not read the glossary yet: they reproduce Bhavin's answer key, so
  that is a separate decision.

## Mic on the breakdown report (S29), in PR 944

- `SpokenBox` in `apps/web/src/screens/v2/ticket/close/ReportSections.tsx`: "Speak in Gujarati" under Problem
  Description and Corrective Action, as in Bhavin's maintenance form. Approved English is added after typed text.
- Migration 0041: `breakdown_report.problem_lang` and `corrective_action_lang` hold the words as spoken. The report
  body takes `problemLang` and `correctiveActionLang`; an unchanged problem carries `ticket.problem_lang` over. No
  reply or screen shows them yet.
- Erasure: trigger `person_erased_scrubs_spoken` replaces a leaver's name in those two columns, in
  `ticket.problem_lang` (nothing scrubbed it before) and in the texts of voice notes. A name written in Gujarati or
  Hindi script is not found by the name rule; that limit is the same for every free-text column.
- Checks: `spoken.test.ts`, `report-spoken-words.test.ts` (close and erasure, real database), gallery
  `desk-close-speak` 3 of 3 with a fake recogniser.
- Blocked: the S27 and S29 wireframes changed, so both need Nimish's approval (`loop approve S27-floor`,
  `loop approve S29-ticket`).
