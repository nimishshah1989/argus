# 0332 — Only the code fields a person touched count as checked

Date: 24 Dec 2026 · Thread "Build part and fault codes". The tester's end-to-end run of ADR 0331 found that changing one field on the close-out card turned all four fields green ("Checked by a person"), so the fields nobody looked at counted as agreements: the accuracy table showed 100% right first time for them, and those agreements weighed against real drafts.

## Decision

1. **"Looks right" checks every field; a change checks only that field.** After a change the other fields keep their colour (blue sure, amber suggestion), the hint says only the changed ones count, and "Looks right" stays on the card for the rest.
2. **The codes are still sent as shown.** Once the person changes anything, the report carries every code the card shows (as before), now with `codes.checked`: the fields the person looked at (`system`, `part`, `fault`, `cause`). The server keeps that list in `code_suggested.checked`, beside what the app suggested. No new column.
3. **Learning and accuracy read only checked fields.** A field not in `checked` is neither an agreement nor a correction for ADR 0331's drafts, replay and accuracy table. A report stored without the list (sent before this change) counts every field, as before.
4. **The reader's lists were left alone.** The tester also asked for "chiller" to read as Coolant. Every chiller in the plant's 2026 log is a spindle-oil chiller, which the plant codes separately (CHI), so it stays under Other. "Coolant leakage from pipe near spindle" stays an amber suggestion (Spindle). A rule that skips the word after "near" would break "Air leakage near the ATC", which really is the ATC. The plant can teach either word through ADR 0331's drafts.

## Consequences

- The codes stored on a report can still include fields the person did not touch (they are stored as the person's, as in ADR 0330). Only the learning figures tell the two apart.
- The learning page says when every ready word has been decided, rather than "No word has enough checks yet".
