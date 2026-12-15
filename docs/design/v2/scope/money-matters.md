# Coverage: Money Matters (`screens/v2/money-matters`, S22)

Written 24-Nov-2026 by Plan from the v1 page `MoneyPage.tsx`, `key-body.tsx` (KeyKpi, KeyBody), `KeyPage.tsx` (FigureDrill), `DrillTable.tsx`, `e2e/analytics-compare.spec.ts` (`openMoney`), the engine figure `money-matters` (`packages/domain/src/analytics/money-matters.ts`, page `mm`, chart `ch-mm`) and the approved wireframe `design/wireframes/S22-money-matters.html`. Tests run on the frozen 11 November answer key (`realReply()`). ADR 0031 §6.

Goes live at `/analytics/cost` in the ticket that deletes v1's `MoneyPage.tsx`.

| Item                                                                                                                   | Source                                                       | v2                                   | Where in v2                                                                                                              |
| ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ | ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------ |
| Title "Money Matters", "Records to {date}"                                                                             | `MoneyPage.tsx`, `analytics.asOf`                            | same                                 | page title; the date in the source line                                                                                  |
| Refusal for anyone but head, plant head, admin (title "Money Matters is for heads and admin" and its body)             | `mayReadMoney`, `analytics.money.refused*`                   | same                                 | the adapter returns the refusal model for a login without money rights: the words only, no figure                        |
| Waits while the login is not known (never the refusal early)                                                           | `MoneyPage.tsx` `meState`                                    | same                                 | the provider reads the login before it builds the page; the kit's loading state until then                               |
| 10 KPI tiles in engine order                                                                                           | `kpis[0..9]`                                                 | better                               | all ten, each once, under three headings (what breakdowns cost, next month, the price of an hour), each with a yardstick |
| Table "Where the money could have been more": lever, machines, hours, money period, money per year, Open; combined row | `tables[0]`                                                  | better                               | every column and row; a lever's name and its note, which the engine glued together, said apart; the combined row last    |
| Table "Where the money was lost": problem, breakdowns, hours, money period, per year, share                            | `tables[1]`                                                  | same                                 | every column and all 24 rows, search and sort                                                                            |
| Chart ch-mm: the 12 biggest problem groups in ₹ lakh                                                                   | `charts[0]`                                                  | same                                 | chart card, numbers under "Show the numbers"                                                                             |
| "See the rows" ticket drill (FigureDrill)                                                                              | `KeyPage.tsx`                                                | better                               | "Show the rows behind Money Matters" opens every ticket in the drawer, no cap                                            |
| An old address with `?drill=ticket:...`                                                                                | `DrillTable` above the page                                  | better                               | opens the same rows in the drawer (LiveFrame), drops the old parameter                                                   |
| Not computed yet                                                                                                       | `analytics.notComputed`                                      | same                                 | the shell says it, title kept                                                                                            |
| Loading, error with retry, offline                                                                                     | `NotReady`                                                   | same                                 | kit states                                                                                                               |
| The tab hidden from a login without money rights                                                                       | `shell-data.ts` `money: true`                                | same                                 | unchanged                                                                                                                |
| Yardstick "+8% vs the 320 days before" on Money lost to breakdowns                                                     | wireframe S22 (ADR 0031 §6: no figure for the period before) | DROPPED. Nimish said yes: 2026-11-25 | the tile shows its share of the yearly loss ("85% of ₹ 64.65 lakh")                                                      |

## Unbuilt from the wireframe (not a v1 item; needs Nimish's written yes)

| Wireframe item                                                     | Why not built                                                | Instead                                                             | Nimish          |
| ------------------------------------------------------------------ | ------------------------------------------------------------ | ------------------------------------------------------------------- | --------------- |
| Yardstick "+8% vs the 320 days before" on Money lost to breakdowns | the engine has no figure for the period before (ADR 0031 §6) | the tile shows its share of the yearly loss ("85% of ₹ 64.65 lakh") | yes, 2026-11-25 |

## More intelligent

| Insight                                                                                   | Data source                       | Engine computes it today |
| ----------------------------------------------------------------------------------------- | --------------------------------- | ------------------------ |
| Verdict: what breakdowns cost, what could have been added, the largest loss and its share | `kpis[2]`, `kpis[4]`, `tables[1]` | yes                      |
| Each tile's yardstick: share of the yearly loss; next month against the average month     | `kpis`                            | yes                      |
| Levers: the biggest lever, its share of the combined total, the hours the four overlap by | `tables[0]`                       | yes                      |
| Chart: the biggest problem against the average of the other bars                          | `charts[0]` / `tables[1]`         | yes                      |
| Lost table: how few problems make up half the money                                       | `tables[1]`                       | yes                      |

## ADR 0150: page action slot, button tiers, machine kinds (15-Dec-2026)

| Item          | Source   | v2     | Where in v2                                                                                                                                                                 |
| ------------- | -------- | ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Page actions  | ADR 0150 | same   | "Show the rows behind" moved from under the verdict; now in the page action slot at the top right of the page, secondary buttons with their icons, same words, same targets |
| Machine chips | ADR 0150 | better | each machine chip wears its kind's icon and colour (turning, VMC, HMC, grinding, conventional, process, utility, DG, robot)                                                 |
