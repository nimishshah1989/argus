# Coverage: Annual Report (`screens/v2/annual-report`, S24)

Written 26-Nov-2026 by Plan from the v1 page `ReportsPage.tsx` (Downloads, ReportReady, KeyBody, FigureDrill, DrillTable), `report-view.ts` (`reportView`, the period line, the empty and not-computed states), `e2e/analytics-reports.spec.ts`, the engine figure `annual-report` (page charts `ch-ry-month`, `ch-ry-pareto`, 12 tables) and the approved wireframe `design/wireframes/S24-annual-report.html`. Tests run on the frozen 11 November answer key (`fixtures/answer-key/annual-report.json`), so the report is 2026 to 11 November.

Goes live at `/analytics/reports?screen=annual-report` in ticket #765, which deletes v1's `ReportsPage.tsx` and `report-view.ts` (Monthly already left v1 in #763).

| Item                                                                                                                           | Source                                                      | v2     | Where in v2                                                                                                                                                             |
| ------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------- | ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tab row Monthly / Annual (the shell's own tabs, one navigation)                                                                | `ReportsPage.tsx` `screenOf`, `SCREENS`                     | same   | the shell's tab row; `?screen=annual-report` opens this report                                                                                                          |
| Title "Annual Report" (the engine's page title when it has one)                                                                | `ReportReady` `title`                                       | same   | page title                                                                                                                                                              |
| Period line "2026 to 11 November"                                                                                              | `report-view.ts` period, `Template lede`                    | same   | the line under the lede, from the plant date                                                                                                                            |
| "Download PDF" → `/api/v1/reports/annual.pdf`                                                                                  | `Downloads`, `PDF.annual`                                   | same   | link beside the period line                                                                                                                                             |
| "Export the whole data set (Excel)" → `/api/v1/reports/workbook.xlsx`                                                          | `Downloads`, `WORKBOOK`                                     | same   | link beside the period line                                                                                                                                             |
| Chart `ch-ry-month`: breakdowns and downtime hours by month, partial month starred `Nov*`                                      | engine chart 1, `KeyBody`                                   | better | bars in calendar order, each with its breakdowns and hours, `Nov*` kept with "to date", the worst month marked; exact numbers under "Show the numbers"                  |
| Chart `ch-ry-pareto`: the 15 costliest machines' hours and cumulative %                                                        | engine chart 2, `KeyBody`                                   | better | five bars (hours · running share of the year) and a tail "10 more of the 15" with their hours together and the running share; the tail opens in place; numbers under it |
| Table "Month by month" (month, breakdowns, downtime hrs, vs prior month, MTTR, BD %, PM hrs, availability)                     | engine table 1                                              | better | five default columns, worst month first, other columns open in place; all eight columns and all rows in calendar order under "Show the numbers"                         |
| Table "Quarter by quarter" (7 columns)                                                                                         | engine table 2                                              | better | worst quarter first, Q4 to date in the tail; all columns under "Show the numbers"                                                                                       |
| Table "Where the downtime comes from" (#, machine, category, age, cell, breakdowns, hours, share, cumulative, months in top 5) | engine table 3, e2e Months-in-top-5 row                     | better | five default columns incl. months in top 5; category, age, cell, breakdowns open in place; all ten under "Show the numbers"                                             |
| Table "By cell" (6 columns)                                                                                                    | engine table 4                                              | better | takeaway, hours a machine against the plant, top 3, tail; every column under "Show the numbers"                                                                         |
| Table "By cause" (4 columns)                                                                                                   | engine table 5                                              | better | takeaway, top 3 by hours, tail; every column under "Show the numbers"                                                                                                   |
| Table "Machine categories — reliability" (7 columns)                                                                           | engine table 6                                              | better | takeaway, MTBF against the plant, top 3, tail; every column under "Show the numbers"                                                                                    |
| Table "Machine age" (5 columns)                                                                                                | engine table 7                                              | better | bars of hours a machine, costliest band first, machines beside each; every column under "Show the numbers"                                                              |
| Table "Maintenance team" (5 columns)                                                                                           | engine table 8                                              | better | takeaway, average hours against the plant, top 3, tail; every column under "Show the numbers"                                                                           |
| Table "Preventive maintenance and long breakdowns" (month, PM entries, PM hours)                                               | engine table 9                                              | better | "1 of 2": PM hours as bars in calendar order with entries beside each; a month with no records keeps its dash; every column under "Show the numbers"                    |
| Table "Preventive maintenance and long breakdowns" (date, machine, hours, problem)                                             | engine table 10                                             | better | "2 of 2": the longest breakdowns ranked, longest marked; every column under "Show the numbers"                                                                          |
| Table "Machines added month by month" (category, start of year, Jan..Nov, added, end; Total row)                               | engine table 11                                             | better | a cell strip per category (a cell a month), added and end beside it; all 15 columns and the Total row under "Show the numbers"                                          |
| Untitled table: blank Action / Owner / Due date rows, captioned "Management commentary and actions"                            | engine table 12, catalogue caption                          | same   | the blank form for paper, unchanged; no takeaway                                                                                                                        |
| "See the rows" ticket drill (FigureDrill)                                                                                      | `ReportReady` `FigureDrill`                                 | better | "Show the rows behind the Annual report" opens every ticket in the drawer                                                                                               |
| An old address with `?drill=ticket:...`                                                                                        | `ReportReady` `DrillTable`                                  | better | opens the same rows in the drawer (LiveFrame)                                                                                                                           |
| Empty report "Nothing was recorded in this period, so this report is empty."                                                   | `report-view.ts` `state: 'empty'`, `analytics.report.empty` | same   | the kit's empty state, title and period line kept                                                                                                                       |
| Not computed yet                                                                                                               | `analytics.notComputed`                                     | same   | the shell says it, title kept                                                                                                                                           |
| Loading, error with retry, offline                                                                                             | `NotReady`                                                  | same   | kit states                                                                                                                                                              |
| Tables not sortable, as printed                                                                                                | `ReportsPage.tsx` doc (Guide §26)                           | better | on screen sorted worst first and searchable; the PDF still prints every table in the engine's order                                                                     |

Nothing is MISSING or DROPPED. The wireframe's own coverage panel agrees: "Nothing below was dropped".

## More intelligent

| What the screen now says                                                                        | Data source                            | Engine computes it already  |
| ----------------------------------------------------------------------------------------------- | -------------------------------------- | --------------------------- |
| Lede: the year's breakdowns and hours, the worst month and the costliest machine with its share | `ch-ry-month`, `ch-ry-pareto`, table 3 | yes (summed in the adapter) |
| Worst month and quarter named, with hours (rank)                                                | tables 1, 2                            | yes                         |
| How few machines hold half the year's downtime, and the top machine's share                     | `ch-ry-pareto` cumulative %, table 3   | yes                         |
| Cells, categories and age bands compared by hours a machine against the plant (peer comparison) | tables 4, 6, 7                         | yes                         |
| Busiest team member; PM peak month; longest breakdown against the average                       | tables 8, 9, 10                        | yes                         |
| Machines added: how many in the year and which category added most (never the Total row)        | table 11                               | yes                         |

## ADR 0150: page action slot, button tiers, machine kinds (15-Dec-2026)

| Item          | Source   | v2     | Where in v2                                                                                                                                                                                                    |
| ------------- | -------- | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Page actions  | ADR 0150 | same   | Download PDF, Export Excel and the rows behind moved from links beside the period line; now in the page action slot at the top right of the page, secondary buttons with their icons, same words, same targets |
| Machine chips | ADR 0150 | better | each machine chip wears its kind's icon and colour (turning, VMC, HMC, grinding, conventional, process, utility, DG, robot)                                                                                    |

## Notes inside their card (23 Dec 2026)

- 23 Dec (Nimish: a note "sandwiched between 2 tables"): the line that says what stands out sits inside its table's card,
  under the title, not loose between two cards.

## Polish only (29 Dec 2026, analytics sweep round 1)

| Item                              | Source                               | v2   | Where in v2                                                                  |
| --------------------------------- | ------------------------------------ | ---- | ---------------------------------------------------------------------------- |
| Words and number formats in place | design sweep checklist (polish only) | same | nothing moved, renamed or removed; only how numbers and one-day labels print |

## Polish only (29 Dec 2026, analytics sweep round 2)

| Item                        | Source                               | v2   | Where in v2                                                                             |
| --------------------------- | ------------------------------------ | ---- | --------------------------------------------------------------------------------------- |
| Worst month pill, bar hours | design sweep checklist (polish only) | same | the pill names the report year's own worst month; hours print with one decimal, grouped |
| Machines-added legend       | design sweep checklist (polish only) | same | reads "Fewer added / More added"; hidden when no machine was added                      |

## Polish only (30 Dec 2026, analytics sweep round 12)

| Item                       | Source                               | v2   | Where in v2                                                                            |
| -------------------------- | ------------------------------------ | ---- | -------------------------------------------------------------------------------------- |
| Costliest machines' shares | design sweep checklist (polish only) | same | each bar's share and the tail's running share print with one decimal ("14.0%", "6.9%") |
