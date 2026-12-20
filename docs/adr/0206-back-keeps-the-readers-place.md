# 0206 — Back keeps the reader's place, and every detail page has a Back button

Date: 20 Dec 2026 · Thread "Fix everything in Bhaven's review notes". Bhaven's review notes (19 Dec), row 40: "There
is no way back from a machine page except the browser back button, and that goes to the top of the Machines register
... Navigation must take the user back to the table they came from. Check this on all pages." Nimish asked for the
whole review to be built and said yes to plan/ seed branches and merging each batch once green (20 Dec, 13:57Z).

## Decision

1. **The place is kept per history entry.** `useKeptState(initial, slot)` (kit `kept-place.ts`) is `useState` whose
   value is stored in the tab's sessionStorage under the history entry it was drawn in (react-router's `idx`, which a
   replaced address keeps, and the path) and the slot's name. Back or Forward to that entry draws the stored value.
   A slot is named by what it belongs to (a table's title, a section's label), never by React's `useId`, which is not
   stable across remounts in a client render. A control with no name keeps nothing.
2. **What is kept:** a `DataTable`'s search, chip, selects, sort, the rows drawn so far and its own scroll; an opened
   `ShowDetail`; the register's "Show all"; the Breakdown log's search, filters and sort (from its first page, as the
   server pages it).
3. **The page scroll** is kept by `PlaceKeeper` (drawn once in `main.tsx`, inside the router): it saves the window's
   scroll per entry, and on Back or Forward scrolls there once the page is tall enough (up to 4 s, or until the
   reader scrolls). `history.scrollRestoration` is `manual`.
4. **A new visit starts clean.** A push to entry N forgets what was kept for N and later (a lost future); a document
   opened afresh forgets everything (its history count starts again). A reload keeps the place.
5. **A Back button on every detail.** The machine page has `BackButton` at its top left: the browser's Back when the
   tab has a page of the app behind it, else the register. Every drawer detail (ADR 0170, full page) has the same
   Back, top left, in place of the ✕; Esc and the browser's Back still close it. The drawer sits over the page's
   sticky tab row, which used to cover its top.

## Consequences

- Kept state lives only in the tab; nothing leaves the browser.
- Two tables with the same title on one page share their kept state.
