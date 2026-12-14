# 0106 — Floor text keeps its glossary reading beside it

Date: 14 Dec 2026 · Proposed in the thread "Store cleaned glossary terms on tickets" (split from "Add voice entry in Gujarati", T5); takes effect when the PR that adds it merges.

## Context

- The floor writes the same word many ways: "leakage", "leakge", "lekage", "લીકેજ". PR 939 added the maintenance glossary (`@uptimo/domain/glossary`), which reads all of them as one term. Measured on the 14 Dec export: 188 variant spellings, 1,039 occurrences.
- Nothing stored that reading. Any count or search on the words saw three problems where the plant has one.
- Nimish, 14 Dec: workers type misspelt English or their own language; the system must understand it without making them write differently. The glossary's own contract is that the original is never changed.
- The table budget is full (D17, ADR 0082): no table if the data fits an existing one.

## Decision

1. **Two columns per free-text field, on the row that holds the text** (migration 0041). `…_norm` is the sentence in lower case with every known spelling replaced by its term; `…_terms` is the list of distinct glossary terms found, in order. Fields: `ticket.problem`; `breakdown_report.problem`, `corrective_action` (`action_…`) and `root_cause` (`cause_…`). No table.
2. **The worker's words are never changed.** The original column stays exactly as written and stays the only text a screen, a PDF or a reply shows. The reading is for counting and searching, and is not in any API reply.
3. **Where the field has words, NULL means "not read yet" and an empty list means "read, no known term".** The two can never be confused, so a count can say how much of the history it covers. A field with no words (a report without a root cause) has no reading and never will: coverage is counted over rows whose original is not NULL.
4. **Written at the moment the words are written.** Raising a ticket and storing a close report read the text with the plant's glossary (the built-in table plus the plant's active `glossary_term` rows) in the same transaction.
5. **A reading never outlives its words.** A trigger empties the reading when the original changes and the statement brought no new reading. This is what keeps an erased leaver's name out of `…_norm`: the erasure is plain SQL and cannot run the glossary.
6. **One re-read fills every gap**, `rereadFloorText` in the tickets module. It compares each row's stored reading with what the glossary says now and writes only the rows that differ. It serves history rows (imports write no reading), rows the trigger emptied, and every row after the plant confirms a new spelling. A row whose words or stored reading changed while it ran is skipped, so two overlapping runs cannot put an older reading over a newer one.
   - `pnpm glossary:backfill --tenant <slug>` is the dry run: rows per field, and per glossary term how many texts name it and under which spellings. `--apply` writes. A second apply writes nothing.
   - The nightly job `glossary.reread` (03:10 UTC, one plant at a time) runs the same function, so nobody has to remember the command after an import, an erasure or a glossary edit.
7. **Imports do not read the text themselves.** They are one-off loads with their own column lists and fingerprints; the re-read covers them the same night, or at once with the command.

## Rejected

- **Overwriting the text with the clean form.** It destroys what the worker said, and a wrong glossary entry could then never be undone.
- **A table of (row, term).** One more table against a full budget, for data that is a property of one row. A `text[]` with a GIN index answers "which rows name leakage" as well.
- **Working it out on every read.** Every count would re-read every sentence of the year, and SQL cannot group on it.
- **A Postgres function that normalises.** The glossary and its script reader are TypeScript, shared with the phone; a second copy in SQL would drift.
- **Redefining `erase_person` to scrub the new columns.** It would copy a long security function to change two lines; the trigger covers every present and future writer of the words.

## Consequences

- Eight nullable columns and two GIN indexes; adding them rewrites no row.
- A raise and a close each make one more small read (the plant's glossary rows).
- After a plant confirms a spelling, counts on old rows change at the next nightly run, not at once.
- The reading holds every word of the sentence in lower case, names included. It is as personal as the original, is covered by the same row security, and is emptied with it on erasure.
- Figures do not read these columns yet. Problem Analysis still reproduces the incumbent's answer key from the raw text; moving it is a separate decision.
- Unverified: the re-read has run only on fixtures. On staging the first dry run's counts should be read before `--apply`.
