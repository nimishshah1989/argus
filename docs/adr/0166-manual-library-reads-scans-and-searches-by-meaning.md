# 0166 — The manual library reads scans, searches by meaning in any language, and writes answers in India

Date: 1 Jan 2027 · Decided by: Nimish (project threads "Use machine manuals in troubleshooting" and "Build Ask the
manual", 1 Jan 2027: "yes do whatever is required to get the feature live", the card "Yes, 8 GB demo" of 09:56Z, and
the Sarvam top-up with model training switched off at 10:03Z). Builds on ADR 0165; amends its items 2, 3 and 6 for the
manual features only.

## Context

The first real manuals (an HMC troubleshooting manual, 90 pages, and its electrical manual, 189 pages) are photocopier
scans with no text layer, partly sideways, in Chinese with machine-translated English. ADR 0165's reader refuses them.
Supervisors and mechanics ask in Hindi, Gujarati or English, often in their own words ("pallet nahi ghoom raha"), and
word search found the right page for 0 of 23 Hindi and Gujarati questions in a prototype, against 35 of 37 for a
multilingual meaning search (thread "Use machine manuals in troubleshooting", 1 Jan). Nimish asked to reuse
well-known open-source parts rather than build a platform, to keep everything inside the existing menus, and to keep
manuals within one company. Amazon Bedrock quotas in Mumbai are still zero on both accounts (AWS case open), and there
are no Anthropic funds, so ADR 0165's Claude path cannot run today.

## Decision

1. **A manual serves machine models, of one company.** `document.model_keys` holds the models it fits (the same key
   as `modelKey` in machine specs: "FMH 500" and "FMH-500" match), beside the old make/model and machine. `kind` says
   troubleshooting, electrical, operation, maintenance, parts or other; a new upload replaces only an older manual of
   the same kind for overlapping machines. Manuals are never shared across companies (row-level security, as for
   every table).
2. **Scans are read on our own server by a reader service** (`services/reader`, Python), not by an AI service:
   Docling with RapidOCR reads every page with its tables, Tesseract reads it a second time, and Tesseract also finds
   the page's rotation. A code (signal X12.3, M code, terminal, alarm number) that only the first reader saw sends the
   page to a person ("pages to check"), as does a weak reading. Each page is kept as read (`document_page`, dated in
   the table budget) with a grayscale WebP picture, upright, at 120 dpi, so a mechanic can always see the original.
   A page is corrected by a person in Settings; the correction is what is searched from then on. Drawings are kept as
   pictures only; reading them needs a vision model and waits for Bedrock.
3. **Alarm and signal rows are found by their code, without AI.** A table row that starts with an alarm number, or
   holds a signal address, becomes its own searchable row (`document_chunk.kind` alarm / signal, `code`). Asking
   "2105" or "X7.4" goes straight to that row.
4. **Search is hybrid, narrowed first to the machine's model**: codes, then Postgres full-text words (with the plant's
   word pairs, "knife arm" = "ATC arm"), then meaning. Meaning uses BGE-M3 (MIT licence, 100+ languages), quantized to
   8-bit ONNX in the reader service: 1,024-number vectors in Postgres with pgvector, exact scan (no index: one model's
   manuals are a few thousand rows). Words and meaning are merged by reciprocal rank fusion (k = 60). Below a meaning
   closeness of 0.45 with no code or word hit, the answer is "not in the manuals" (to be tuned on real questions).
5. **Withheld rows.** A passage or row that tells how to switch off a guard, interlock or keep relay that protects
   people is marked `restricted` when read: it is never searched, never sent to an AI service, and its page picture
   opens only for `manuals.manage`. An admin may release a row after reading it. A written answer step that reads as
   such an instruction is dropped.
6. **Written answers go to a setting of their own**, `AI_MANUALS_PROVIDER`: `sarvam` (Sarvam's chat model,
   `sarvam-105b-conversations`, India) now; `bedrock` (a Converse model in Mumbai) when Amazon opens the quotas; unset
   keeps ADR 0165's provider. Only the manual features use it. The checks of ADR 0165 stay (every step quotes its
   passage), plus: every code in a step must be in its cited passage, and withheld steps are dropped. When the
   provider fails, the mechanic still gets the best passages with their page pictures.
7. **Sarvam data terms as recorded on 1 Jan 2027**: processing in India per Sarvam's trust page; training use of API
   requests and responses switched off on our account by Nimish on 1 Jan 2027; retention for API calls is not
   configurable on this account. Only the question and manual passages are sent, never names (redaction as for every
   AI feature). Sarvam has no balance endpoint: the first "no credit" refusal (HTTP 402) writes an `ai-credit` alarm
   line, which the existing CloudWatch alarm e-mails to the owner, at most once an hour per process.
8. **The reader runs beside the app**, one container, at most 1 CPU and 5 GB, reached only on the compose network
   (`READER_URL`). It reads one manual at a time, 20 pages a job, each reading in a fresh child process so its models
   leave memory afterwards. Its image is built only when `services/reader` changes (tag = that folder's git tree
   hash). The demo machine grows to 8 GB (t4g.large) for it. Every Postgres the product runs on must have pgvector:
   RDS 16 has it; the demo and every test database use `pgvector/pgvector:pg16`.

## Consequences

- Reading costs CPU, not money: about 5 to 8 seconds a page, so a 190-page manual takes 20 to 30 minutes, during
  which word search is not yet available for it. Vectors add about a second a row.
- Manuals, their text and page pictures never go into the repository (it may be public); tests use made-up text.
- Past tickets are evaluation material only, run locally, never committed.
- Follow-ups: answers in the asker's language checked by the same rules (codes identical before and after), drawings
  through a vision model, a reranker if the gate misjudges on real questions, a correction that re-cuts rows resets
  rows an admin had released.
- Screens (Settings > Machines "Manuals", the Fix Finder box, the ticket page block, the page viewer) follow approved
  wireframes.
