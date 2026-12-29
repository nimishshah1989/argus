# HANDOFF

## Where this session stopped (29 Dec 2026, thread "Stop design slips on every page")

- Shared polish, round 2 (polish only: nothing moved, renamed or removed), found by the page walker on a Cosmos-size
  local copy and by the four area threads:
  - "Show detail" is a small outlined button (cards.css), like "Show the numbers", not loose grey text.
  - No card inside a card (rhythm.css 22); on-the-hour times read "3 h", not "3 h 0 min" (format.ts).
  - Phone Settings lists and tabs (rhythm.css 2, 23); greyed-out buttons readable (24); list heading gap (25); heat
    table's first heading left (26); ticket action row even on a computer (27); table buttons on one line (28);
    Settings menu always 264 px (29).
  - Tab rows never wrap (scroll sideways if they must); phone filter chips one row (rhythm.css 2).
  - Kit select in a form field styled like the inputs; switch off = light outlined track (crud.css).
  - Row names (`th scope="row"`) read as body text, middle of the row; the head look is for `thead th` only
    (table.css, on the seed). Empty-Desk-card rule (rhythm.css 8) skips cards with form fields.

## Next

- Round 3 (needs a seed, protected chart files): worst-first bars top-down, thousands separators on bar labels, Open
  button only on rows that open something (printed-table), one 24-hour clock everywhere, Waiting pill colour, phone
  header search squeezed by a long title.
- Layout check on every pull request (ADR 0390, branch claude/layout-check-wip in the sweep thread).
- Whole-app list: /mnt/project-files/design-sweep/LIST.md.
