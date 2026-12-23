# Handoff: one design rhythm for every page (23 Dec 2026)

- Ask (Nimish, 23 Dec 06:28 IST): oversized boxes and columns look ridiculous; one rhythm on every page; icons/colours that help; every look change must do a job in a factory.
- Audit: local demo company, ~80 pages crawled at 1440 px and 390 px, each page measured for boxes with mostly empty space, table columns over 1.8x their widest value, rows over 70 px, controls over 56 px. Findings and the ranked upgrade list: /mnt/project-files/design-rhythm/AUDIT.md.
- Built (CSS only, new kit sheet `apps/web/src/ui/v2/rhythm.css`, loaded by sheets.ts' glob): short non-first table columns hug their values; page tab rows fit their tabs and scroll on one line on a phone; the corner-day heat calendar caps cell width on a desk and fits a 390 px phone; phone tile sets two to a row; mouse-sized buttons on a desk (ADR 0310, seed plan/mouse-sized-controls-seed b9abff35, Nimish chose it on a card 23 Dec 01:17Z).
- Before/after pictures: /mnt/project-files/design-rhythm/*.jpg. No sideways scroll at 390 px on Today, Monthly report, Breakdown log.
- Not checked: dark mode by eye, Gujarati, real phones, gallery visual baselines (CI).
- Also in 1162 (coordinator asks, 23 Dec 01:19Z/01:22Z): a table with no free-text column (no `td[data-wide]`) is width auto and its `.v2-table-card` fit-content, min 640 px; a tile set's `.v2-kpi-more` hover line is screen-reader only (it grew the hovered tile and so the whole row: Breakdown overview 240 -> 195 px under the pointer).
- Trap: in dev the kit sheets load with v2.css AFTER the others, so a rhythm.css rule at the same weight as a v2.css rule loses. Button rule excludes larger controls by name (.v2-speak-open, .v2-target, .v2-auth-card/.v2-fix-form/.v2-floor-pair descendants).
