# 0081 — Below 1440 px the drawer floats over the page instead of squeezing it

Status: superseded by ADR 0170 (15 Dec 2026): every detail now opens as a full page.

Date: 14 Dec 2026 · Decided by: Nimish (staging feedback, 14 Dec: "page is half", on the Machines register with the Registers and splits drawer open on a laptop).

## Context

- The v2 shell gave the open drawer its own 420 px grid column at every width above a phone. On a 1280 px laptop that left the page about 800 px: the title wrapped, the plant name was cut, and cards were squeezed to half a screen.
- On a phone (760 px and below) the drawer already covered the page.

## Decision

1. From 761 to 1439 px the open drawer is fixed to the right edge, over the page. The page keeps its full width, and from 1280 px the rail keeps its names as it does with the drawer closed.
2. From 1440 px the drawer still takes its own column and the page reflows beside it (about 960 px of page or more).
3. The Desk and the board keep the ticket beside the list (ADR 0056) at every width above a phone: they are locked to the incumbent flow.
4. The page under the floating drawer stays live: pressing another chip or figure swaps the drawer, and Close, Escape or Back close it, as before. No scrim, so the page can still be read beside it.

## Consequences

- On a laptop the drawer hides the page's right 420 px while it is open, instead of squeezing the whole page.
- The column only changes at 1440 px and up, so charts measure again only there.
