# 0211 — Work flow carries the old page's figures; people stay in name order

Date: 20 Dec 2026 · Thread "Rebuild the Desk per Bhaven's review" (batch 10, Team).
Bhaven's review notes (19 Dec), rows 69 and 71.

## Decision

1. **Row 69.** Work flow already sits under Team (PR 977). It now shows the old page's figures in the old order:
   average time to start, time to start, average hands-on repair, hands-on repair, breakdowns raised, paused,
   jobs handed over, shared, hours logged. A **Workload** table follows the fixes: per person, hours logged, jobs
   worked, days with work, hours a day and stretches over 4 h. A day in the people grid reaches full colour at
   8 hours logged, as on the old page.
2. **Row 71.** One copy only: the analysis stays on the Work flow tab beside Manpower under Team, and a person's
   page opens their own work flow (ADR 0204). No second copy is built inside Manpower.
3. **People stay in name order.** The old page's "Sort: Hours logged" is not built: ADR 0110 §4 says nothing
   ranks people. Bhaven's row asks to copy the old page, so this is Nimish's call; the sort is a few lines to add.

## Not built

The sort by hours (above) and the old page's switch to count stretches over 4 h in full.
