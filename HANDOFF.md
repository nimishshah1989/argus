# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-30 · **By:** project thread "Review and fix every screen's design" · **Branch:** claude/project-thread-yj8ftn

## This PR (1313): phone tables as cards (Nimish's yes, 30 Dec)

- data-table.tsx: every cell carries `data-label` (its column's name); the table carries `data-cards` when `asCards`
  (3-7 columns, at most 2 number columns, no quarter summaries). rhythm.css 39 draws such a table as cards at
  ≤760 px: title + row buttons on top, label/value lines, heading row as a sort strip. Laptops unchanged.
- table-fit room() skips card tables. Ranking and figures tables (drill ranking, Money Matters, month tables) still scroll; unsortable headings leave the strip.
- Pictures: /mnt/project-files/design-sweep/phone-cards/.

## Next

- Today downtime drill: "Top 50%" ("Yes") takes ~500 px; its sort value isn't text, so table-rhythm
  columnWidths never marks it short.
- Drill dates print 24-03-2026 while reports print 18-Nov-2026 (the drill's own formatter).
- The machines-from-photos handoff (PR 1306) is in that thread's notes: keys, Bhaven's letter, ai:consent on Cosmos.
