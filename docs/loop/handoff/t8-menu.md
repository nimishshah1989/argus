# Handoff: #886 ticket 8, the menu of five questions (ADR 0069 decision 5)

Branch `claude/project-thread-om4cza-t8-menu`, draft PR #896 against `claude/project-thread-om4cza`.

## Done

- `shell-data.ts`: five sections named as questions, in the ADR's order. Their tabs are the ADR's page list, on existing routes. Folded pages (Action Center, Team Focus, BD % and PM, Category and cell, Shift KPIs) get no tab of their own. Their entries point at Today, or at the explorer's current route (MTTR and MTBF). The pages stay at their routes, in the group's screen row and in the search (deduplicated).
- Manpower now sits under "Is the team coping", and the forecast screens under "How the month went" (`live.tsx`, gallery views).
- New labels in English and Gujarati. Added Gujarati for menu labels that were blank.
- New test `apps/web/src/screens/v2/menu-questions.test.ts`.

## Blocked

1. **Guide and Data checklist in the header.** The header is drawn by `apps/web/src/ui/v2/shell.tsx` and styled in `shell.css`. Both are protected (plan-only), so loop-guard failed when I first tried this. A new kit file under `ui/v2/` also needs `docs/design/v2/KIT.md`, which is protected too (`kit-index.test.ts`). For now the Guide stays the rail's last entry, and the Data checklist stays a tab of Today. A plan ticket must add a `links` slot to `Shell`'s header. The shape I built and then reverted: `HeaderLink { id, label, href, icon?, tone?: 'risk' | 'neutral', current? }`, drawn after the search and before the bell. The checklist pill reads "N records to fix", counted as `itemsOf(figure.value).length` of the engine's `data-checklist` figure (or "Data checklist" when there are 0 or it's not computed). The Guide is an icon button "?". Feed it through `WhoContext` from `LiveFrame`, querying figures only for `readsAnalytics` roles. After that, drop the Guide from the rail and the checklist from Today's tabs.
2. **Old tests assert the old menu and fail.** I did not edit them (the ADR says these change in plan tickets):
   - `apps/web/src/screens/analytics/shell/shell-data.test.ts` lines 45, 61, 87, 102.
   - `apps/web/src/screens/v2/nav.test.ts` lines 34-43 and 52.
   - e2e (not run here): `e2e/analytics-shell.spec.ts` (SECTIONS, L82, L103), `e2e/analytics.spec.ts` (L232-245 rail list), `e2e/v2-shell.spec.ts` (SECTIONS, L36, L67, L70, L89), `e2e/gallery/v2-shell.spec.ts` (8 links, now 7), `e2e/analytics-machines.spec.ts:357`.

## Next

- Plan ticket: the header slot, plus the old assertions above.
- Merge with or after tickets 4 and 5. Until ticket 4 lands, "Team load" opens the Dashboard, which doesn't show team load yet.

## Unverified

- I didn't run e2e or look at the gallery in a browser.
