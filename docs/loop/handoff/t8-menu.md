# Handoff: #886 ticket 8, the menu of five questions (ADR 0069 decision 5)

Branch `claude/project-thread-om4cza-t8-menu`, draft PR against `claude/project-thread-om4cza`.

## Done

- `shell-data.ts`: five sections named as questions, tabs = the ADR's page list on existing routes; the Guide is a `header` section (off the rail). Folded pages (Action Center, Team Focus, BD % and PM, Category and cell, Shift KPIs) have no tab: their entries point at Today / the explorer's current route (MTTR and MTBF); the pages stay at their routes and in the search.
- Header: `ui/v2/shell-header.tsx` (Header moved out of `shell.tsx`) draws `links`: the Data checklist pill ("N records to fix" from the engine's `data-checklist` figure, or "Data checklist") and the Guide "?". Built by `headerLinks` in `nav.ts`, fed through `WhoContext` from `LiveFrame`.
- Manpower now sits under "Is the team coping"; the forecast screens under "How the month went" (`live.tsx`, gallery views).
- New labels in English and Gujarati; Gujarati added for the existing menu labels that were blank.
- New test `apps/web/src/screens/v2/menu-questions.test.ts` (18 tests).

## Blocked

Old tests assert the old menu and fail; not edited (the ADR says the screen-order tests and `shell-data.ts` sections change in plan tickets):

- `apps/web/src/screens/analytics/shell/shell-data.test.ts`: lines 45, 61, 87, 102.
- `apps/web/src/screens/v2/nav.test.ts`: lines 27, 34-43, 52.
- e2e (not run here): `apps/web/e2e/analytics-shell.spec.ts` (SECTIONS list, line 119), `apps/web/e2e/analytics.spec.ts` (lines 225-245, 282, 318), `apps/web/e2e/v2-shell.spec.ts` (SECTIONS, lines 48, 53, 70, 89), `apps/web/e2e/gallery/v2-shell.spec.ts` (8 links), `apps/web/e2e/analytics-machines.spec.ts:357`.
  A plan ticket must rewrite them for the new menu.

## Next

- Plan ticket: update the old assertions above.
- Merge after (or with) tickets 4 and 5: until then "Team load" opens today's Dashboard, which does not show team load yet.

## Unverified

- e2e and the gallery in a browser were not run.
