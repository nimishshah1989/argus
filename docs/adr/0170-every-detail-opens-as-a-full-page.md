# 0170 — Every detail opens as a full page, never a side drawer

Date: 15 Dec 2026 · Decided by: Nimish (staging feedback, 15 Dec: "whenever you open a detail page; make it a full page view"; decision card the same day: "Yes, details and lists"). Supersedes ADR 0081 and the "beside the list" part of ADR 0056 point 4.

## Context

- A machine name already went to the machine's own page (ADR 0085). Everything else still opened in the shell's 420 px right drawer: a person, a cell, a decision, a Desk or board ticket, and the rows behind a figure (for example "See the 129 machines" on the Machines register). Nimish read that drawer as "the machine page opening as a right-side half popup".

## Decision

1. The shell's detail (the `drawer` spec: entity, rows behind a figure, a screen's own ticket) opens as a full page at every width: it covers the page from the rail to the right edge, under the header, which stays for the search.
2. This covers the rows behind a figure too: a list is a detail.
3. The page under it stays mounted and scrolled where it was, out of reach (`inert`) while the detail is open, so ✕, Esc and the browser's Back return to the same scroll, tab and filters. The URL rules are unchanged (`?drawer=kind:id`, `/desk/<ticket>`).
4. The Desk and the board are no exception any more: a ticket opens full page there too; Back returns to the list.
5. On a wide screen the rail keeps its names whether a detail is open or not.
6. Forms (`FormSheet`) are not details and keep their sheet.

## Consequences

- Pressing another chip while a detail is open happens from inside the detail (chips in it swap it); the page under it cannot be clicked until it closes.
- Detail content that was laid out for 420 px now has the page's width; tables in the rows behind a figure gain the most.
- e2e and gallery specs that clicked the page beside an open drawer, or asserted the ticket beside the list, were rewritten to the full-page behaviour.
