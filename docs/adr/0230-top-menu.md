# ADR 0230: The menu is a fixed top row on a wide screen

- **Status:** accepted (Nimish, 21 Dec 2026, decision card "keep 7 menu items")
- **Supersedes in part:** ADR 0075 (rail open on a wide screen) and Bhaven's review row 23 (pin the rail)

## Context

Nimish (21 Dec): the left menu's expand and collapse feels odd, and the page should get the whole width. He chose a
top menu with seven names rather than five with more grouped away.

## Decision

1. From 1024 px wide the rail becomes the left part of the header row: Today, Breakdowns, Machines, PM, Team, Reports,
   Chat, then the Desk as the row's one filled button. It never expands or collapses; the pin goes.
2. Spares opens from Machines and Park for later from Reports, as a drop-down on hover or keyboard focus (`NavItem.under`).
   Each section's pages stay in its own tab row on the page, unchanged.
3. The page's name moves to the top of the page; the header's heading stays for a screen reader (the page copy is drawn
   from attributes, so the text appears once).
4. A detail page (ADR 0170) now starts at the left edge under the header.
5. Below 1024 px nothing changes: the slim rail from 761 px, the menu button on a phone, where a grouped item is listed
   right after its parent.

## Consequences

- The header row holds the menu, the "Updated" stamp, the search (an icon below 1440 px), the header links and the
  profile; the page tab row and sticky table heads keep their 60 px offset.
- Tests that read the rail's links change on the plan seed (order and the grouped items).
