# 0330 — Part and fault codes read from a breakdown's own words

Date: 23 Dec 2026 · Thread "Build part and fault codes". Nimish, 23 Dec: Bhaven sees part and fault codes as one of the product's biggest selling points if they are done well.

## Context

A breakdown report holds the operator's problem and the technician's corrective action as free text, plus one maintenance code (`maint_code`, mirrored into `failure_component` by the close screen). In the 2026 log (1,350 rows), 39% of reports carry only "E" or "M", so "which part fails most" and the repeat figures group unrelated faults together. The cause is written plainly in about 7% of reports.

`failure_component`, `failure_mode`, `failure_cause` and `failure_action` (migration 0015) already exist, but they all validate against one flat list, `failure_code`, which on Cosmos holds the maintenance codes. Insight 8 and the 7- and 30-day repeat figures read them. Changing what they mean would silently change live figures.

## Decision

1. **Five separate codes on the report** (migration 0140): where on the machine (`code_system`), which part (`code_part`), what went wrong (`code_fault`), why (`code_cause`) and what was done (`code_action`). Each code is short text from the starting lists in `packages/domain/src/fault-codes/catalogue.ts`. The `failure_*` columns keep their meaning.
2. **Who stands behind the codes** is stored with them: `code_source = 'read'` (the app read them and nobody has looked) or `'person'` (a person picked or confirmed them). `code_read_version` records which reader version read the row, so a better reader re-reads only what it wrote. A re-read never touches a person's codes. A trigger empties an app reading when the words under it change.
3. **The reader is rules, not AI.** `readFault(problem, action, hint)` matches the glossary-normalised text (so "lekage", "paip" and Gujarati script fold in) against word lists. Nothing leaves the plant, and the same words always give the same codes. An AI pass would need the plant's consent and must stay in India, so it waits until the rules' limits are measured and the plant agrees.
4. **Sure or suggestion.** Each code the reader finds is marked sure only when a plain word names it and no other code from the same list appears in the same text. A code read only from the corrective action, a loose word ("display", "clamp") or a bare "not working" is a suggestion. **Old records keep only sure codes.** A close-out shows suggestions for the technician to confirm or change.
5. **The reader never writes a cause.** The database refuses a cause unless a person gave it.
6. **The starting lists are ours.** They were written from the plant's own history for CNC machine tools and the utilities around them. Nothing is copied from ISO 14224, which is a paid standard written for oil and gas equipment. "Alarm" and "not working" are one fault code, because people labelling the same records could not tell them apart either.
7. **Colour on the close-out card.** Each code shows who stands behind it, in colour and in words: checked by a person, sure but not checked, only a suggestion, or blank. Colour is never the only sign.
8. **Learning from people's checks.** Nimish, 24 Dec: the system should keep learning from human validations.
   - Every check keeps both halves: `code_suggested` holds what the app suggested (code, word, sure, reader version, the two texts), next to the codes the person chose. Without it a correction can never be told from an agreement, so it ships with the first close-out that sends codes.
   - Per field, a person's code that differs from the suggestion is a **correction** (strong evidence). One that equals it is an **agreement**, counted as weaker evidence because "Looks right" can be tapped without reading. A field the reader left blank and the person filled is a **miss**.
   - Corrections that repeat (the same word, the same wrong code, the same right code, from more than one person) become a **proposed word rule**. Each proposal is replayed against every checked record and shows how many it would fix and how many it would break. It takes effect only when a named person at the plant approves it, as a new reader version. One wrong tap never changes the reader, and nothing changes silently.
   - Accuracy per field over time is computed from the checks (corrections and misses against all checks), so the figures in this ADR are replaced by the plant's own.
   - Bhaven's marked sheet is the first batch of checks. Proposals, replay and the accuracy view are later changes, each shown to Nimish first.
9. **Filling old records** is a command, `pnpm codes:read --tenant <slug>`. It runs dry by default and prints counts per code; `--apply` writes. It runs on the demo first. On Cosmos it runs only with Nimish's own yes.

## Measured accuracy (approximate; labels are Claude's, not the plant's)

Hand-labelled samples from the 2026 log: 150 held-out rows, then a fresh 110 after the word lists were tuned.

| Code (sure only)                   | Right when shown          | Filled on |
| ---------------------------------- | ------------------------- | --------- |
| Where on the machine               | 97% (fresh) / 98% (first) | 66% / 73% |
| Part (of records that name a part) | 90% / 98%                 | 55% / 56% |
| What went wrong                    | 97% / 100%                | 30% / 41% |

Across the whole log, the reader is sure of where on the machine for 807 of 1,304 non-PM breakdowns, of the part for 486, and of the fault for 461. Until Bhaven checks a sample, part codes on old records count as estimates in any "which part fails most" figure.

## Consequences

- Plants cannot rename or add codes yet; that follows once Bhaven has checked the lists (a `list_item` list per code kind, seeded from the catalogue).
- The close-out confirmation, the analysis by part and the repeat figures keyed on system + part are separate changes. Each changes a screen or a live figure, so each is shown to Nimish first.
- A new reader version is a code change plus a bump of `FAULT_READER_VERSION`; the command then re-reads only rows the app wrote.
