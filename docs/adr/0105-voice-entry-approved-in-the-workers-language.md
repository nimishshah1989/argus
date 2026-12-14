# 0105 — Voice entry: the worker approves a card in their own language; speech-to-text is pluggable

Date: 14 Dec 2026 · Decided by: Nimish (project chat, 14 Dec, three messages: follow Bhavin's tool; "only the shop floor folks would use local language … share a voice note and the system transcribes and creates a card in local language that they can approve … and he can edit"; "Sarvam should also be considered … incorporate the ability to learn better from more and more voice notes").

## Context

- Bhavin's phone app has run "Speak in Gujarati" on the Cosmos floor since October 2026 (`docs/discovery/bhavin-v3/voice.js`). It uses the browser's recogniser, translates through a relay, Chrome's on-device translator or public Google Translate, and asks the worker to check the **English**. Many floor workers do not read English.
- The breakdown history spells one word many ways, and mixes Gujarati written in English letters into English sentences. In the 14 Dec export's problem and action text (3,259 cells) the glossary (PR 939, `@uptimo/domain/glossary`) folds 188 variant spellings, 1,039 occurrences.
- The spec already ruled (DIFFERENCES D6, ADR 0002): no public translation service; Sarvam speech-to-text behind a provider interface; the text always shown back before it counts. M3, which held it, was parked on 13 Nov. This ADR un-parks the voice half only. WhatsApp stays parked.
- There is no speech key and no recorded floor audio today.

## Decision

1. **Where.** The local language is for shop-floor screens only. The mic sits where Bhavin put it: one full-width "Speak in Gujarati" button under the problem box, with his keyboard-microphone hint under it. The rest of the tool stays English.
2. **The flow.** The button opens a sheet. The worker picks Gujarati, Hindi or English (the phone remembers), speaks or types, reads what was understood **in their own language**, corrects it, and presses "Looks right, use it". Nothing reaches the ticket before that. Typing in the box is always there, and so is the phone keyboard's own microphone.
3. **Two texts, never one overwriting the other.** `ticket.problem_lang` (in the schema since 0001, unused until now) holds the worker's approved words. `ticket.problem` holds the English the desk, the reports and the figures read. Floor cards show the worker's words; every other screen shows the English.
4. **The English is made by the system, in this order:** the speech provider's own translation when a key exists; else the rule path, which needs no service: Gujarati and Devanagari read into English letters by a fixed table, then every known spelling folded into its glossary term. The rule path is a word-for-word reading, not a translation, and the sheet says so. Public Google Translate is not used (D6 stands).
5. **Speech-to-text is a provider behind one interface** (`SpeechProvider.transcribe(audio, language, keyTerms)`), chosen by configuration:
   - `sarvam` (first choice, when `SARVAM_API_KEY` is set): the worker's recorded note is sent to Sarvam `saaras:v4`.
   - `browser` (no key): the browser's `SpeechRecognition` fills the same sheet live, as Bhavin's app does today.
   - typing, always.
6. **Learning loop.** Every approved note is stored as a labelled pair: the audio (when one was recorded), what the provider heard, what the worker approved, the language and the provider. Three uses, in order of when they pay off:
   - now: a word the worker corrected becomes a glossary suggestion, which a supervisor confirms on the existing Settings glossary; confirmed terms are sent to the provider as key terms on the next request (Sarvam takes up to 50);
   - now: the share of notes approved without an edit is the accuracy figure, per language and provider, on our own floor;
   - later, not built here: once a few hundred consented pairs exist, fine-tune or adapt an open model on them and compare it to the hosted one on held-out notes.
7. **Consent and retention.** Audio is personal data. It is kept 90 days after approval, and only when the plant has switched on keeping audio. The transcript pair is kept with the ticket.

8. **Where it is stored: no new table (D17).** What the service heard and what the worker approved are one `ai_suggestion` row (feature `transcription`): the reading is the suggestion, the approval is the decision (`accepted` when nothing was changed, `changed` otherwise). A kept recording is a `file` row of kind `voice` with its bytes in the row, at most 512 KB; migration 0040 widens the rule that only a logo may carry bytes. The nightly job `speech.purge` empties recordings after 90 days.
9. **Gates before a recording leaves the plant:** a key (`SARVAM_API_KEY`), the plant's signed consent (setting `speech.consent`, which like `ai.consent` has no write path in the app yet and is recorded by us with the signed file), and a daily limit per plant (`SPEECH_DAILY_NOTES`, 300 by default). Any gate closed, or the service failing, and the phone falls back to its own recogniser. There is no pretend transcription outside tests.

## Providers compared (checked 14 Dec 2026; none measured on Cosmos audio yet)

| Option                                        | Gujarati and Hindi                                         | Hosting                                                                                                      | Cost                                           | What was verified                                                                                                                  | What was not                                                          |
| --------------------------------------------- | ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ | ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| **Sarvam `saaras:v4`**                        | Both (`gu-IN`, `hi-IN`), plus translate and code-mix modes | Hosted API outside our own servers; ADR 0002 counts it among the services whose data leaves our India region | ₹0.49 a minute pay-as-you-go, ₹100 free credit | Endpoint, `api-subscription-key` header, WebM/Opus accepted, `keyterms` up to 50, REST meant for clips under 30 s (docs.sarvam.ai) | Accuracy on shop-floor speech; where Sarvam processes and keeps audio |
| Google Speech-to-Text `chirp_3`               | Not confirmed here for `gu-IN`                             | Regional endpoints only; an India region is not confirmed                                                    | Not checked                                    | The model needs a regional endpoint                                                                                                | Gujarati support, an India region, price                              |
| AI4Person IndicConformer (self-hosted)        | Built for Indian languages                                 | Our own server; needs a GPU the current single EC2 does not have                                             | Compute only                                   | `AI4Person/IndicConformerASR`: MIT, 112 stars, last push June 2025                                                                 | Accuracy; effort to serve it                                          |
| AI4Person IndicWhisper (Vistaar)              | 12 Indian languages                                        | Self-hosted, GPU                                                                                             | Compute only                                   | Paper abstract: lowest error on 39 of 59 benchmarks, 4.1 points lower on average; repo MIT, 102 stars, last push June 2025         | Per-language figures for Gujarati                                     |
| OpenAI Whisper / faster-whisper (self-hosted) | Multilingual; Gujarati quality unknown                     | Self-hosted, GPU for speed                                                                                   | Compute only                                   | `openai/whisper` MIT, about 114,700 stars; `SYSTRAN/faster-whisper` MIT, about 27,500 stars, active Nov 2026                       | Any Gujarati or Hindi accuracy figure                                 |
| Browser `SpeechRecognition`                   | `gu-IN` proven by Bhavin's app; `hi-IN` untested           | Audio goes to the browser vendor's speech service                                                            | Free                                           | Not in Firefox; partial in Chrome and Safari (caniuse, MDN)                                                                        | Where the audio is processed                                          |

Tools for the later fine-tune, also checked: `huggingface/peft` (Apache-2.0, about 22,000 stars, active), `vasistalodagala/whisper-finetune` (MIT, 372 stars, last push May 2023), `k2-fsa/sherpa-onnx` (Apache-2.0, about 16,600 stars, active) for serving a small model without a GPU.

**Pick: Sarvam first, the browser as the no-key fallback, an open model as the later third provider.** It is the only option where both languages, the audio format a phone records, a key-term hint and a per-minute price are all confirmed in current documentation; it needs no GPU; and it was already the spec's choice. The well-starred open projects are general speech models, and the Indic-specific ones are small and quiet since mid-2025, so an open model is a later bet that our own labelled pairs make testable, not something to stake the demo on.

## Rejected

- **Ask the worker to check the English** (Bhavin's flow as is): they often cannot.
- **Public Google Translate**: sends problem text to a public service with no agreement (D6).
- **Fold look-alike words automatically by edit distance**: "chuck" would become "check" and "value" would become "valve". Of 30 suggestions on the real export about a third were wrong. A near-spelling is only ever suggested.
- **A self-hosted model now**: no GPU, no audio to test on.

## Consequences

- Without a key the feature works through the browser recogniser, so the worker's voice goes to the browser vendor, exactly as with Bhavin's app today. With a Sarvam key it goes to Sarvam instead. Either way it leaves the plant.
- Needs from Nimish: a Sarvam API key (`SARVAM_API_KEY`), and 20 to 30 real voice notes so the first accuracy figure is measured, not assumed.
- Unverified: how either recogniser spells English loan words in Gujarati script on a real phone. A wrong reading is fixed by a glossary row, not by code.
- The figures (Problem Analysis word counts) still read the raw text, because they reproduce Bhavin's answer key. Reading the glossary there is a separate decision.
