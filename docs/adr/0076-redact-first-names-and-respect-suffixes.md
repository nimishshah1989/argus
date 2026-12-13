# 0076 — Redact first names and "-bhai" / "-ben" forms before AI and analytics

Date: 13 Dec 2026 · Decided by: Nimish (deferred the gap on 13 Dec, then asked for it to be fixed the same day, project thread "Fix remaining issues before factory trial"). Audit item M6 (`docs/audit/2026-12-13-production-readiness.md`).

## Context

`identity/redact.ts` replaces every person's full name, short name and login name, the plant name and phone numbers with `[P1]`, `[PLANT]`, `[PHONE]` before any text reaches Claude (`modules/ai/suggest.ts`). The analytics loaders (`modules/analytics/load.ts`, `insights-load.ts`) run free text through the same redactor before the engine sees it.

On the floor a person is rarely written by full name. Reports say "Tarak", "Tarakbhai", "Tarak bhai", "Navyaben" or "તારકભાઈ". A person with no short name, or any respect suffix, passed through unredacted to Claude and to the engine. Measured on the answer-key workbook with fake names written into the text, first names ("navya", "ishir", "anvi") and "bhai" were among the Problem Analysis top words.

## Decision

1. **First names.** The redactor also redacts the first word of every multi-word name or short name, skipping a title (Mr, Mrs, Ms, Dr, Shri, Sri, Smt, Kum, Md, Er), so "Dr. Asha" gives "Asha". A first word under three letters is left out, because it matches ordinary words more often than a person ("Om", "Al").
2. **Respect suffixes.** Any person term may carry one suffix, joined, spaced or hyphenated: bhai, bhau, ben, behen, bahen, ji, and the Gujarati ભાઈ, બેન, બહેન, જી. The whole form becomes one placeholder.
3. **Longest term first, one placeholder per person.** All terms sit in one alternation, longest first, so a login "tarak.f" is replaced whole rather than as "[P1].f". "Tarak", "Tarakbhai" and "Tarak bhai" get the same `[Pn]`, so the reader (Claude, or a person reading a figure) sees one colleague, not three. The placeholder shapes do not change: `[Pn]`, `[PLANT]`, `[PHONE]`.
4. **Placeholders are not words.** The three text readers in the engine (the problem classifier `problemFeatures`, the Fix Finder index, and the Problem Analysis words table) drop `[Pn]`, `[PLANT]` and `[PHONE]` before tokenising (`analytics/placeholders.ts`). A suggestion or a top word never depends on who was named.
5. The terms stay derived inside `createRedactor`. `RedactionTerms.firstNames` and `.honorifics` are optional: absent means derive and use the default list, and an empty list turns them off. The tests use the empty lists to reproduce the redactor from before this ADR.

## Proof that analytics numbers do not move

`apps/server/test/redaction-analytics-unchanged.test.ts` writes fake names in every form into every report of the answer-key workbook (2,000+ real rows), then runs the whole engine twice: over the text as the old redactor left it, and as the new one leaves it.

- Every figure computes the same numbers, flags, statuses and drill ids, exactly.
- Text differs only where a name was, and only in Problem Analysis (`a10-problems`): its suggestion confidences and its words table, which before carried names as words.

## Consequences

- A vendor or part name that contains a person's first name as a whole word ("Ojas Electricals" when an "Ojas Patel" works there) is now redacted too, as short names already were. Spare names are counted by text (critical spares, team spares), so such a spare would be counted under its redacted name. Checked on the answer-key workbook against the real staff list (13 Dec): none of its spare, problem, corrective-action or observed-by texts holds a staff first name, and the engine output is identical with the old and new redactor. Accepted: over-redaction is the safe side for the AI path.
- Real data could hold "Tarak: oil leak" and "Tarakbhai: oil leak" on the same machine. They now read as the same text, so an exact-text count (top problem per machine, repeats) could merge two such rows. The answer key has no such pair. That would be the correct count.
- Suggestions already stored keep the redaction they were made with. No backfill.
- Not covered: unrecorded nicknames ("Bhura"), names written in Gujarati script when the person row holds only Latin script, and two-letter first names.
