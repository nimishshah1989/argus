# Handoff: floor logins' rail

## State

- Done: `screens/v2/nav.ts` `navItems` gives a login with no analytics sections and no desk (operator, board) the rail Floor (`/floor`) and Live board (`/desk/board`). Before, ADR 0072 moved the Guide to the header and their rail was empty. `board/Page.tsx` marks Live board as current for them.
- Seed `plan/rail-floor-seed` (e659a890) changed `nav.test.ts` to expect the two items.

## Checked and left as intended (DOMAIN §3)

- Plant head has no Desk "Mine" and no Floor "PM jobs": DOMAIN §3 gives the plant head no start, update or close on any ticket, and the code says so (`desk/model.ts` `mayOpen`, `floor/register.ts` `MAINTENANCE`). Showing either would list work they can't act on. A product call for Nimish if he wants a read-only view.

## Tests

- vitest nav, board, desk: 60 passed. Typecheck clean, lint clean.

## Next step

Merge once CI is green.

## Blocked

None.
