# Handoff: tone tags only on a breach (ADR 0072, #886 ticket 2a)

`outlierTakeaway` and `concentrationTakeaway` (`apps/web/src/screens/v2/insight.ts`) now print their line in the neutral tone ("Note"). Only `targetTakeaway` and `changeTakeaway` carry loss, risk or gain. Three tests that asserted the old tone were updated to the ADR 0072 rule; nothing else changed.
Left open: Shift KPIs' own breakdown-map line ("Half of the breakdown hours come from 13 of 125 machines") is still a risk; it moves into the Breakdown explorer (ticket 5), where it should become neutral too.
