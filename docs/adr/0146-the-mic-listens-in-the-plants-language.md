# 0146 — One mic button; the plant sets the language, a person may override it

Date: 15 Dec 2026 · Decided by: Nimish (project chat, 15 Dec: "there should just be a mic button. People can speak in Gujarati in Gujarat, Hindi in MP, etc.")

Amends ADR 0105: the floor no longer picks a language each time. The approve-card flow (speak, read it in your own language, edit, approve) is unchanged.

## Decision

- The button reads **Speak**, with a mic icon. No language in its name, no language picker on the way in.
- The language is, in order: the person's own choice, the plant's, Gujarati. The plant's is the setting `speech.language` (`gu-IN`, `hi-IN` or `en-IN`), set by head or admin under Settings, Company. A person's own choice is the setting `speech.language.person.<person id>`, set from the sheet's line "Listening in Gujarati. Change" and removable with "Use the plant's language". Both are plain `setting` rows, so no migration.
- `GET /speech` answers `{ server, lang, plantLang, personLang }`; `PUT /speech/language` sets or clears the signed-in person's own. The note route still takes `lang`, which the phone sends from `GET /speech`.
- This is not `company.language` (the language of the screens). The plant can keep English screens and a Gujarati mic.

## Why not auto-detect

Sarvam's docs say `language_code: "unknown"` turns on detection and the reply carries `language_code` and `language_probability` (read 15 Dec 2026, docs.sarvam.ai speech-to-text). We do not use it yet. A clip is 5 to 30 seconds of a worker saying a few words, often with loan words in English; a wrong guess would put the wrong script in the card and feed the wrong glossary pairs. A fixed language is also what the English-conversion rule path needs to know. Worth testing on the 20 to 30 real notes once they exist: if detection agrees with the plant language on nearly all of them, a plant value `auto` is a small change.

## Consequences

- A plant that never sets the language gets Gujarati, as before.
- The phone's own last pick (localStorage) is used only where there is no signed-in service (the gallery, tests).
- A deleted person leaves a stray setting row holding only a language code.
