# 0122 — My dashboard is a tab of "What needs me now", edited in place, with no grid library

Date: 14 Dec 2026 · Thread "Let people build their dashboards" (T8). Follows ADR 0120 (the catalogue) and ADR 0121 (sharing).

## Context

- Nimish (14 Dec): "customized dashboards where one can even create their own views from a selection of capabilities available". The plan asks for add, remove, resize, reorder, a filter per card, save, reset and share with a role.
- Bhavin's tool opens on one fixed Home dashboard of counts and charts. This screen keeps that idea (the first thing you see is your numbers) and adds the choice of which numbers.
- ADR 0072 and ADR 0078 fixed the menu: five questions, each with a row of tabs. Tests pin both.
- The kit has no draggable grid. The usual library for it (`react-grid-layout`) brings its own CSS and a second layout model.

## Decision

1. **Where it lives.** `/analytics/today/dashboards`, the fourth tab of "What needs me now", after Inbox, Nudges and Owners. The menu of five questions does not change. The pages that say what to do stay first; the dashboard is what a person chose to watch.
2. **One page, two states.** "Change cards" turns the page into its own editor: the same cards, with handles. Nothing reaches the server before Save; Cancel drops the draft. There is no separate builder screen.
3. **A dashboard that is not yours is changed by copying it.** The role's standard and a dashboard shared with you are read-only. "Make a copy" starts a draft of your own, which opens first once saved.
4. **Our own grid, in the kit** (`ui/v2/dash-grid.tsx`, `dash.css`): CSS grid of twelve columns, pointer drag and resize, arrow keys to move and Shift with an arrow to resize. The layout rules are pure functions (`screens/v2/dashboards/layout.ts`): cards never overlap and never float. No new dependency.
5. **Tablet and phone.** Under 1024 px the cards stack in reading order and the handles are not drawn: cards can be added, removed and set up there, but not rearranged.
6. **A card never computes.** `parts.ts` reads what the engine printed; a cell that prints two values at once is treated as words, not as a number. A card with nothing to draw says why in one grey line.
7. **A card's own years.** A card may ask for other years than the page; each distinct choice is one more read of the figures, through the same cache.
8. **Admin.** From the same page an admin sets the dashboard on screen as the standard for a role, or puts the product's own back.

## Rejected

- **Making the dashboard the landing page of Today.** That replaces the inbox Nimish approved in ADR 0072. It is his call; the route and the model allow it in one line.
- **A sixth menu entry.** ADR 0072 decision 5 fixed five.
- **`react-grid-layout`.** A dependency with its own stylesheet for what is 250 lines here, and it would bypass the kit's tokens.
- **Entries for technicians and the wall screen in their menus.** Their dashboards exist as data and the page opens for them by address, but adding a menu entry changes the locked phone and TV flows, which ADR 0083 leaves to Nimish.

## Consequences

- Two catalogue shapes changed while building: the trend of BD % and PM split now follows PM hours (its BD-hours table prints the share inside each cell), and MTTR and MTBF has no trend (its month table pairs an MTTR row with an unlabelled MTBF row). MTTR by month is offered from the annual report.
- Card tables are cut to the rows the card asks for. The full table is one click away, on the page the card opens.
- Unverified: drag and resize by touch on a real tablet above 1024 px; the Gujarati tab name (`મારું ડેશબોર્ડ`) needs a native check.
