# Handoff: a template for every setup list, part D (the plant's rules)

Thread "Add templates and uploads to every setup list". ADR 0356 addendum 7-8. Stacked on PR 1243.

## Done

- Escalation ladder, Severity and SLA, and Figures and targets files. Each downloads filled with the plant's current values (`StepRunner.filled`); loading it back unchanged changes nothing.
- SLA rows save through accountability's `saveSlaPolicy` (shift check, audit, open tickets re-timed with the job queue).
- Figures change the analytics profile through its own resource (setup may now call analytics).
- Upload buttons on the ladder, Severity and SLA, and Figures and targets pages; setup page lists the three last.
- The hidden dropdown sheet is now "Dropdown lists"; files with the old "Argus lists" sheet are still read as templates.
- Translations: no file (app wording, not company data).

## Checks

- `apps/server/test/setup-rule-files.test.ts` (3), round trip 17/17, setup template tests, shared + web + tools tests, gallery board-settings 6/6, typecheck, eslint, boundaries.

## Not verified

- Templates opened in real Microsoft Excel. The e2e count "2 of 17" assumes a new company has no ladder or figures row until a page first opens them.

## Next

- The empty-company walk-through.
