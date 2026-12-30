# Handoff: People table fits a laptop (29 Dec)

- Done: People columns Name (job title only) / Team and cell / Shift / Level / Access (four fixed places) / Phone; row buttons (Edit + Open or Give login) in DataTable's pinned action cell (`DataTable.action`); Team and Level dropdowns (`CrudSpec.selects`, `TableSelect.all`); `CrudSpec.open` (row's own page; switch-off moves to the bulk bar; no On/Off column). Kit-wide: every CrudPage list's buttons move into the pinned action cell (no "Actions" column), table headings vertically centred (rhythm.css 17), settings lists of 8+ columns pad 10 px.
- Checked locally with 111 people (92 without a login): the table is exactly the card's width at 1440 and 1470 px (no sideways scroll); Edit and Open line up on every row. Picture: /mnt/project-files/settings-clear/people-table-redo-1470.png.
- Seed: plan/people-table-seed (people-specs.test, level-bulk.test, e2e switch-off via the bulk bar).
- Watch: under ~1400 px wide (with the Settings side list) the table scrolls sideways again with the buttons pinned; the Settings menu replacing the main menu (settings thread) frees ~270 px.
- Unverified: e2e suite (Docker) only in CI.
- Follow-up in this PR (coordinator 10:27Z): every table's dropdown filters now sit on the search's line (`TableBar.filters`, rhythm.css 18); People intro no longer says "Their login is separate".
- Next PR (not in this one): Access says "Desk (part)" in the row instead of the grey dotted style, then drop the Access sentence; one button per row if the person page can hold the details form.
