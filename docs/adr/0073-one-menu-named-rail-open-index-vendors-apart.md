# 0073 — One menu, a named rail, an index of what is open, vendors counted apart

Date: 13 Dec 2026 · Decided by: Nimish (staging feedback, 13 Dec: "why do we need the 3 lines on left of 'manpower' that again opens the menu", "now there is no way to go back", "this thing on right; do we need this now across pages?"). Amends ADR 0061 (On this page) and ADR 0072 (issues-first pages).

## Context

- On staging the header's menu button showed on a wide screen beside the rail, which is already the menu: two menus. The kit hides the button above the phone width, but the shared icon-button style loaded after it and showed it again.
- The rail named its five questions only on hover, so from Manpower nothing on screen said how to get back to "Why machines stop".
- ADR 0072 moved every table into "All the numbers", closed. The page index (ADR 0061) still listed each of them, about 17 entries on MTTR and MTBF, which undoes the issues-first page.
- The Manpower verdict said "handled by 16 people" and its Fix-first cards named "Imptex Team", a vendor, as a slow person. The page's own figure is "Team Members Tracked, incl. vendors", and the approved S10 wireframe keeps the vendor apart ("including Imptex Team (vendor)").

## Decision

1. One menu. On a wide screen the rail is the menu and the header's menu button is hidden. On a phone the button opens the rail as before.
2. From 1280 px wide the rail stays open with the five questions named. With the drawer open it goes back to icons that open on hover.
3. "On this page" lists only the sections outside a closed fold. On an issues-first page it shows the open parts, or nothing when there are fewer than three, until the reader opens "All the numbers". The search still finds every section.
4. A row the Manpower table types "Vendor" is a vendor team, not a person. The verdict says "N people and M vendor team(s)". Fix-first cards, the team figures they compare against, and the chart leave vendors out. The full table in "All the numbers" keeps them.

## Consequences

- On a wide screen the page loses 152 px to the named rail.
- The question-led landing pages that Nimish asked for on 13 Dec are a separate map, which he approves before any rebuild. This ADR only fixes what staging showed.
