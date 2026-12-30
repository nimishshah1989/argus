# Handoff: Settings pages clear and working

Thread "Make every settings page clear and working" (29 Dec 2026). Nimish approved S84–S87 at 07:24Z ("Approve all four"); seed `plan/settings-clear-seed` holds the wireframes, approvals and ADR 0348.

PR 1219 (S84 + S85 tree) merged 29 Dec 08:54Z. Seed for the follow-up PR (live-board switch + S86): `plan/settings-board-seed` at 332c5ae (`Plan-base`): route pins 352 to 353, Machines order lists with the Live board column, the 77b journey reading the production switch as on = counted.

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

## Live-board switch (S85 point 2, follow-up PR)

- Stored in `machine.metadata.hiddenFromBoard` (no migration), saved by `PUT /machines/:id/live-board` (`plant/machine-board.ts`), one audit line `machine.live_board` per change, optional reason. Hiding waits on approval switch 2 when it is on (ADR 0349 said it joins that gate).
- Read by server `offBoardMachineIds` (tickets board, sign-off feed) and web `screens/board/data.ts` `onBoard` via `/config` `hidden_from_board`. Both replies carry the flag only when true, so every other row reads as before.
- Settings > Machines: "Live board" column with a switch per row, and bulk "Show on live board" / "Hide from live board".

## All or only this one (S86, same PR)

- Machine page PM planning (`machine/PmPlanning.tsx`, `PmScope.tsx`, `pm-scope.ts`): a new interval asks All machines of type X or Only this one. All = the type's plan (made if none) + this machine's own plan + other machines' plans on the type's interval; machines on another interval are named and keep it. A type with no plan of its own takes its most common interval (plans loaded from a file are one per machine).
- Saves are one `PUT /settings/pm-plans/:id` each, not one transaction: a failure part-way shows the error and Save again finishes. Changing an interval does not move dates already planned (unchanged behaviour); the wireframe's "next dates move" line was not built.

## Checked (follow-up)

- Local demo: hiding LT-02 removes it from `/desk/board`, switching it back shows it; bulk hide of two lathes with a reason. S86 on TC-14 (14 turning centres, TC-04 at 60 and TC-09 at 30): "11 other machines follow, TC-04 (60 days), TC-09 (30 days) keep"; after Save for all, the other 11 and the type are at 45, TC-04/TC-09 unchanged; Only TC-14 changed TC-14 alone.
- Unverified locally (no Docker): the new server test `machine-live-board.test.ts`; CI runs it.

## Next

1. S87 Approvals page moved to the People thread (ADR 0349, merged as 1222).
2. Desk "Actions" tab (Nimish 08:51Z), see project memory.

## Switch words (Nimish, 29 Dec screenshot)

- The production switch read "Not counted in production data" beside an off switch on every row. Now on = counted, named "Counted in production data: <code>", with "Counted" or "Not counted" beside it; the live-board switch says "Shown" or "Hidden". The intro line names what it is about ("Production data switch: a machine switched off…").
