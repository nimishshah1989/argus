# HANDOFF

## Where this session stopped (22 Dec 2026, thread "Fix everything in Bhaven's review notes")

- PR "Report rows say each word once" (this branch): engine `bareCell`/`cellTitle` (packages/domain/src/analytics/cell-name.ts) used by every `Cell …` label; `codeLabel`/`codeTitle` print a code once when its list label only repeats it; annual month list skips leading months with no records; annual "machines added" sentence hidden when none were added; chart title "Breakdowns and hours by month, last year and this".
- Tests: packages/domain/test/report-labels-once.test.ts, apps/web/src/screens/v2/annual-report/added-none.test.ts (both fail without the fix).
- Not changed: annual team table "<name> Team" (name + type, as the old report); the Reports section subtitle "How the month and the year went" (shared by Monthly and Annual tabs).

- Report downloads (bug sweep 22 Dec, ADR 0229, seed plan/downloads-as-recorded-seed): `loadEngineData(tx, id, false)` skips the redactor for the workbook, report PDFs and audit pack only; PDF slanted labels rotate about their own point; annual PDF period "1 January to <date>"; number headings right-aligned; one heading per repeated title, "None in this period." for an empty table; monthly headline hours = the month's own total (12-month chart's last point).

## Next

- After merge: live check on Cosmos and demo; tester re-tests Annual and Monthly labels.
- tools/answer-key, pii, pseudonymise, no-utility-guess tests need private data (`pnpm private-data:pull`, ADR 0241); they fail locally in a sandbox without it, CI has it.
