# 0312 — A takeaway that says nothing is not drawn; shading only when it picks out a few rows

Date: 23 Dec 2026 · Thread "Set one design rhythm for every page", upgrades 4 and 14 of the 23 Dec audit
(`/mnt/project-files/design-rhythm/AUDIT.md`). A routine kit call under Nimish's ask that "every aesthetic shift also
should be functional".

## Context

- `outlierTakeaway` (screens/v2/insight.ts) prints "Note: Nothing stands out here." when no item is far from the
  rest. The 23 Dec crawl found it up to 5 times on one page (Breakdowns vs PM 5, Energy 3, Action Center 2). It tells
  the reader nothing and pushes the figures down.
- The cumulative cut (ui/v2/cumulative-cut.ts) shades the rows that together make half of an additive loss
  (Bhavin's "top 50% of downtime hours"). When the loss is spread out, 3 of 4 or 4 of 5 rows are shaded, and the
  shading picks out nothing.

## Decision

1. `TakeawayData` gains `quiet?: true`. `outlierTakeaway` marks its "nothing stands out" line quiet, and `Takeaway`
   draws nothing for a quiet line. Lines that carry a fact, a target miss or a change are unchanged.
2. `cumulativeCut` returns a cut only when it holds at most half of the rows with a value; otherwise no row is shaded
   and no "Shaded rows make half of the total" note shows. Ties stay in or out together, as before.

## Consequences

- Tests that drew every takeaway now expect a quiet one to be absent (bottleneck, energy, forecast-lab insight tests);
  `insight.test.ts` pins `quiet: true`; `cumulative-cut.test.ts` pins the spread-out case.
- A page whose sections all have nothing standing out simply shows its figures.
