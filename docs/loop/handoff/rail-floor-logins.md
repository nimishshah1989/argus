# Handoff: floor logins' rail

## State

- Done: `apps/web/src/screens/v2/nav.ts` `navItems` gives a login with no analytics sections and no desk (operator, board) the rail Floor (`/floor`) and Live board (`/desk/board`). Before, ADR 0072 moved the Guide to the header and their rail was empty. `apps/web/src/screens/v2/board/Page.tsx` marks Live board as current for them.
- Seed `plan/rail-floor-seed` (e659a890, then 4a706a23 for the Guide e2e, then 6606e5e5 for the v2-shell e2e) changed `apps/web/src/screens/v2/nav.test.ts` to expect the two items.

## Checked and left as intended (DOMAIN §3)

- Plant head has no Desk "Mine" and no Floor "PM jobs": DOMAIN §3 gives the plant head no start, update or close on any ticket, and the code says so (`apps/web/src/screens/v2/desk/model.ts` `mayOpen`, `apps/web/src/screens/v2/floor/register.ts` `MAINTENANCE`). Showing either would list work they can't act on. A product call for Nimish if he wants a read-only view.

## Tests

- vitest nav, board, desk: 60 passed. Typecheck clean, lint clean.

## Next step

Merge once CI is green.

## Blocked

None.

## Don't repeat

- `Screens: none` only passes when every file is kit, changelog or handoff. The rail lives with S01 (the menu, #896) and the board page is S30, so the PR lists `S01-dashboard, S30-board`.
