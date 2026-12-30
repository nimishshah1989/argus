# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-30 · **By:** project thread "Review and fix every screen's design" · **Branch:** claude/project-thread-yj8ftn

## This PR (1308): rupee amounts right-aligned like the other numbers

- screens/v2/printed-page/table.ts: a rupee amount ("₹ 1.84 cr", "₹ 61.43 lakh", "₹ 83,432") counts as numeric
  (right-aligned) and sorts by the rupees it stands for. Printed text unchanged. Seen on Money Matters.
- Daytime shared rounds live on all three sites (d42b4a3): 1294 empty commentary, 1296 Category 9rem,
  1298 one decimal style per bar series, 1299 no empty action column, 1302 pinned-edge shadow (table-fit
  `data-more`, rhythm 37), 1305 short first column hugs its values (rhythm 38). Polish only.

## Next

- Today downtime drill: "Top 50%" ("Yes") takes ~500 px; its sort value isn't text, so table-rhythm
  columnWidths never marks it short.
- Drill dates print 24-03-2026 while reports print 18-Nov-2026 (the drill's own formatter).
- Phone Logins: Role half under the pinned Edit / Switch off buttons; needs phone tables as cards (Needs Nimish).
- The machines-from-photos handoff (PR 1306) is in that thread's notes: keys, Bhaven's letter, ai:consent on Cosmos.
