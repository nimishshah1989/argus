# Handoff: smaller Today top cards, bigger header search (23 Dec 2026)

- Ask (Nimish, 23 Dec 06:12 IST, with a screenshot of the demo): the Today top boxes are too big; Bhaven's review row 2 asked for a larger, centred, prominent search.
- Top cards: `screens/v2/dashboard/today.css` lays the three KpiCards as one row each (count | name over meaning | Open). Same DOM, so the e2e that reads `.today-top` region "Action Center" `.v2-kpi-value` and link "Action Center: Open" is untouched. The hover line (`.v2-kpi-more`) stays for screen readers only.
- Tiles: `ui/v2/cards.css` makes `.v2-tile-set > .v2-kpi` a column with the link at the foot, so links in one row line up.
- Search: new `ui/v2/header-search.css` (imported by `shell-header.tsx`; `shell.css` is protected): up to 560 px, centred, 48 px tall, action-coloured icon; title never wraps; plant name and freshness give way first. Phone: the box shows its word and fills the room between title and account; plant name hidden on a phone (it was already cut to "Demo Pre..."). Still the one search (no in-page box), Ctrl/Cmd K unchanged.
- Checked locally on the demo company at 1440, 1280, 1100, 1024, 800, 390, 360 px: no sideways scroll, header fits. Pictures: /mnt/project-files/today-top-search/.
- Separate from PR 1149 (solid header colour), which touches tokens.css only.
- Not checked: dark mode by eye, real phones, Gujarati label length.
- Screens: S01-dashboard (Today and the shell header; loop-guard wants it because today.css sits outside the kit).
