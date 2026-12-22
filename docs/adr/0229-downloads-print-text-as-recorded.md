# 0229 — The plant's own downloads print text as it was recorded

Date: 22 Dec 2026 · Thread "Fix everything in Bhaven's review notes". Whole-app bug sweep, 22 Dec. Nimish (21 Dec): take the best design call, tell Bhaven after.

## Context

The engine reads free text (problem, observed by, root cause, corrective action, spares, register notes) through the plant's redactor, so a name or phone in it becomes `[P1]` before any figure is computed (ADR 0076). ADR 0059 put people's names back on screens, PDFs and the workbook where the engine prints a person code, and left the redacted free text as "a separate decision". The plant's whole-data Excel, the monthly and annual PDFs and the audit pack are built from the same load, so the plant's own export showed "Observed by: [P1]" where its log holds a name. The annual PDF's period also read "2026 to 23 December" while the page says "1 January to 23 December 2026".

## Decision

1. `loadEngineData(tx, tenantId, false)` (its `redact` argument) skips the redactor. Only the workbook route, the report PDFs and the audit pack use it: they are built on the spot for a signed-in user of that plant, inside its tenant transaction, and never stored.
2. Everything else keeps the redactor: served and frozen figures, `kpi_snapshot`, the AI, every screen reply. `packages/domain` is unchanged.
3. The annual PDF's period reads as the page: "1 January to <day> <month> <year>".
4. The report PDF prints a number column's heading over its figures, one heading for two tables under the same title, "None in this period." for an empty table, and keeps a heading with what follows it.

## Consequences

- A plant's download now matches its own log, as the old tool's export did.
- A download is a document the plant keeps; it can carry names. The AI and stored figures still never see them.
- Tests: `apps/server/test/downloads-as-recorded.test.ts`, `apps/server/test/report-pdf-layout.test.ts`; `report-pdf.test.ts` pins the new period.
