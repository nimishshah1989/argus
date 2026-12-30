# Coverage: Monthly Report (`screens/v2/monthly-report`, S23)

The screen's coverage before this change lives in its PR (#763). This file starts with ADR 0150.

## ADR 0150: page action slot, button tiers, machine kinds (15-Dec-2026)

| Item          | Source   | v2     | Where in v2                                                                                                                                                                                                                                                                                                                   |
| ------------- | -------- | ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Page actions  | ADR 0150 | same   | Download PDF, Export Excel and the rows behind moved from underlined links beside the period line; day-by-day calendar cells print the hours bold with the day small in the corner (was "23 · 137.3"); now in the page action slot at the top right of the page, secondary buttons with their icons, same words, same targets |
| Machine chips | ADR 0150 | better | each machine chip wears its kind's icon and colour (turning, VMC, HMC, grinding, conventional, process, utility, DG, robot)                                                                                                                                                                                                   |

## Notes inside their card (23 Dec 2026)

- 23 Dec (Nimish: a note "sandwiched between 2 tables"): the line that says what stands out sits inside its table's card,
  under the title, not loose between two cards.

## Polish only (29 Dec 2026, analytics sweep round 1)

| Item                              | Source                               | v2   | Where in v2                                                                  |
| --------------------------------- | ------------------------------------ | ---- | ---------------------------------------------------------------------------- |
| Words and number formats in place | design sweep checklist (polish only) | same | nothing moved, renamed or removed; only how numbers and one-day labels print |
