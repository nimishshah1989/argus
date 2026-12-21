# ADR 0234: The menu is a foldable sidebar again

- **Status:** accepted (Nimish, 21 Dec 2026: "bhaven likes the menu on the side which is foldable; so let's get it back there")
- **Supersedes:** ADR 0230 decisions 1, 3 and 4 (the top row, the page name on the page, the detail from the left edge).
  Keeps ADR 0230's order and grouping. Replaces the hover slide-out of ADR 0075 and the pin of Bhaven's review row 23.

## Context

ADR 0230 moved the menu to a top row because the old rail's hover slide-out felt odd to Nimish. Bhaven prefers the
menu on the side, foldable. Nimish agreed, and still does not want the slide-out over the page.

## Decision

1. From 761 px the menu is a sidebar on the left. It has two states: open (168 px, icons and names; Nimish 21 Dec: the longest name, "Park for later", plus a small margin) and folded (60 px,
   icons; a link's name shows on hover). It never opens over the page.
2. One button at the sidebar's foot folds and opens it ("Fold the menu" / "Open the menu"). Open is the default, and the
   choice stays in this browser (the same stored key as the old pin, so someone who pinned it keeps it open).
3. The order and groups are ADR 0230's: Today, Breakdowns, Machines (Spares listed under it), PM, Team, Reports (Park
   for later listed under it), Chat, then the Desk as the sidebar's one filled button. A grouped page is set in under its
   section when the sidebar is open.
4. The page's name is back in the header; a detail page starts where the sidebar ends.
5. A phone keeps the header's menu button and the menu that slides in over the page.

## Consequences

- Tests that read the menu list all ten links again on every width; the fold button's name changes ("Fold the men" in
  the control-order lists). The action-center rail test now checks that a folded sidebar stays 60 px under the pointer.
  Changed on the plan seed.
