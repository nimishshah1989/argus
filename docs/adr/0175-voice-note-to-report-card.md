# 0175 — A spoken report becomes the floor report's card

Date: 16 Dec 2026 · Thread "Make Hindi voice notes into accurate tickets". Nimish, 16 Dec 02:32Z: "make the hindi voice note transcribing and converting it to a card for confirmation part really good; use the best of models and parsing"; 02:37Z: the card is the floor report filled in. Block 0175–0179 (RESERVED.md).

## Decision

1. **One note, the whole report.** Step 1 of the floor report gets "Speak your report" (the same speak sheet, ADR 0105/0146). What the person approves is read by `readNote` (`@uptimo/domain/glossary`) into the report's own card: the machine, stopped or running, and the problem. The report opens on the step that still needs an answer: Step 3 (the card, ready to send) when machine and situation were both said, Step 2 when only the machine was, Step 1 with a note when no machine was. The words are always kept for Step 3. Nothing is sent without the person's tap.
2. **The parser is rules, not a model, and it never guesses.** Machine = a code's letters spoken as letter names in Devanagari, Gujarati or English ("वीसी", "એચએમસી", "vc"; B/V swaps allowed) followed by its number as digits or a number word in Hindi, Gujarati or English (1–99), or a number beside "नंबर"/"machine" when only one machine has it. Only the plant's own machines can match. Stopped/running = cue words with negation ("चालू नहीं" is stopped, "बंद नहीं" is running) and a cue about the machine itself outranks one about a part. Terms = the glossary, with Gujarati/Hindi endings split off ("સ્પિન્ડલમાંથી").
3. **Measured, not assumed.** `packages/domain/test/voice-note-card.test.ts` scores two sets written from the plant's real ticket problems: 62 notes used for tuning (all fields right) and 32 held-out notes written afterwards. The held-out set scored 21/32 whole cards right on first run; the general fixes it showed (more script spellings, "तो" between "चल" and "रही", "तीस नंबर वाली टीसी") bring it to 31/32. The miss left: a machine named by its kind ("कंप्रेसर वन" for COMP.-01). Both sets are Claude-written, not recordings, and not checked by a native speaker.
4. **Speech-to-text stays Sarvam `saaras:v4`** (ADR 0105) until real recordings say otherwise. `tools/voice-eval.ts` scores Sarvam on a folder of real notes (WER, CER, and the card fields) three ways: no hints, glossary hints, glossary plus machine codes, so the hint list is chosen by measurement.

## Not done here

- Machines named by kind or name ("compressor one", "grinding machine").
- Hints from the speaker's own cell's machines; an AI pass for notes the rules leave open; English for the desk without the server (the phone's rule-made English stays word-for-word).
