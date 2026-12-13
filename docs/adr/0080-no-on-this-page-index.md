# 0080 — No "On this page" index; a page's sections stay in the search

Date: 13 Dec 2026 · Decided by: Nimish (staging feedback, 13 Dec: "this thing on right; do we need this now across pages?", and again on the PM calendar the same evening: the list was still showing). Supersedes the rail and jump menu of ADR 0061 and the open-sections index of ADR 0075.

## Context

- ADR 0075 kept the index but listed only open sections. On a page with three open parts (the PM calendar: the calendar, how the jobs were judged, jobs this month) it still showed, and took a column of the screen for three links to things already in view.
- Since ADR 0072 every page leads with its answer and closes the rest under "All the numbers"; a page is short enough to read without an index.

## Decision

1. The v2 shell draws no "On this page" rail on wide screens and no jump menu on a phone, on every page.
2. A page's sections stay in the search (Ctrl/⌘ K): typing a section's name still jumps there, hinted "On this page".
3. On the pages that index their sections (all but Desk, Floor and Settings), a pasted `#section` link still lands on its section (`useSections`).
4. The `OnThisPage` component and `useCurrent` stay in the kit, unused by the shell; `useSections` and `jumpTo` remain the shell's, for the search and the link landing.

## Consequences

- The content takes the full width beside the menu rail; the grid column for the index collapses on its own (`.v2-body:has(> .v2-onpage-rail)` no longer matches).
- Nothing is lost: every section that was listed is reachable by the search and by its link.
