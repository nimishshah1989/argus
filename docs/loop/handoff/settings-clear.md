# Handoff: Settings pages clear and working

Thread "Make every settings page clear and working" (29 Dec 2026). Nimish approved S84–S87 at 07:24Z ("Approve all four"); seed `plan/settings-clear-seed` holds the wireframes, approvals and ADR 0348.

Seed for this PR: `plan/settings-clear-seed` at af67abb (`Plan-base`). Any later change to the pinned order or approvals goes on that seed first.

## Done in this PR (S84)

- `PageGuide` (`apps/web/src/screens/v2/settings/page-guide.tsx`, beside the Settings frame: only Settings pages use it, so it is not a kit file): what the page is, what it changes, an example, optional related link; "Hide this" folds it to one line, kept per page in local storage (`uptimo.guide.<id>`).
- Drawn once by the Settings frame (`screens/v2/settings/View.tsx` `PageBody`) for all 21 plant pages, and on Severity and SLA (`/desk/settings`). Words: `packages/shared/src/i18n/settings-guide.en.ts` (Gujarati blank, as every new catalogue).
- The box sits at the top of the page column, above each page's own title: the 21 pages draw their titles in different ways, so putting it under each title would mean editing every page.
- Shifts line: hours rounded to one decimal (was "29.016666666666666 h").

## Machines tree (S85, same PR)

- `settings-plant/tree-model.ts` (areas = segments in board order, then types = machine category), `machine-tree.tsx`, `type-summary.tsx`; the pick lives in `?area=&type=`.
- Kit `CrudSpec.scope` (crud-model `scopedItems`): the list, its counts and ticks cover only the picked node.
- Type summary reads `GET /settings/pm-plans?type=<category>` (the type's full PM plan and its machines' own plans).
- Bulk: Count in production / Leave out of production, one `PUT /machines/:id/production-data` per machine; the kit's reason rides along as an optional `reason` kept on the audit line.
- Segments and groups: `inMenu: false`, linked from the tree.
- Pinned control order (gallery `board-settings-order`): seed adds the box per page and the tree lists (`board-settings-order-tree.ts`, regenerate after any Machines page change).

## Checked

- Local demo as admin: box on ladder, machines, analytics profile, audit pack and Severity and SLA; Hide survives a reload; phone layout stacks.
- Unit tests (guide catalogue covers all 22 pages, render, shift rounding), typecheck, lint, ui:check.

## Next

1. Per-machine "show on live board" switch (machine.metadata, board filters in tickets/board.ts, signoff-feed, web board/data.ts `onBoard`), plus bulk show/hide.
2. S86 "all or only this one" on the machine page's PM card.
3. S87 Approvals page moved to the People thread (ADR 0349).
