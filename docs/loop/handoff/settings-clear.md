# Handoff: Settings pages clear and working

Thread "Make every settings page clear and working" (29 Dec 2026). Nimish approved S84–S87 at 07:24Z ("Approve all four"); seed `plan/settings-clear-seed` holds the wireframes, approvals and ADR 0348.

## Done in this PR (S84)

- `PageGuide` (`apps/web/src/screens/v2/settings/page-guide.tsx`, beside the Settings frame: only Settings pages use it, so it is not a kit file): what the page is, what it changes, an example, optional related link; "Hide this" folds it to one line, kept per page in local storage (`uptimo.guide.<id>`).
- Drawn once by the Settings frame (`screens/v2/settings/View.tsx` `PageBody`) for all 21 plant pages, and on Severity and SLA (`/desk/settings`). Words: `packages/shared/src/i18n/settings-guide.en.ts` (Gujarati blank, as every new catalogue).
- The box sits at the top of the page column, above each page's own title: the 21 pages draw their titles in different ways, so putting it under each title would mean editing every page.
- Shifts line: hours rounded to one decimal (was "29.016666666666666 h").

## Checked

- Local demo as admin: box on ladder, machines, analytics profile, audit pack and Severity and SLA; Hide survives a reload; phone layout stacks.
- Unit tests (guide catalogue covers all 22 pages, render, shift rounding), typecheck, lint, ui:check.

## Next

1. S85 machine tree + S86 "all or only this one" (Settings > Machines). The per-machine board switch goes in machine.metadata like `excludedFromProduction`.
2. S87 Approvals page: five switches, all off; waiting changes need storage, decided in ADR 0349.
