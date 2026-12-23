# Coverage: Manpower (v2, `screens/v2/manpower/`)

Built from `screens/analytics/ManpowerPage.tsx` (deleted in the PR that made this screen live), `KeyPage.tsx`, `key-body.tsx`, `page-content.ts`, `e2e/analytics-manpower.spec.ts` (A4) and the engine figure `a4-manpower` (`a4-manpower.ts`). Unit-test data is the frozen answer `fixtures/answer-key/a4-manpower.json`. **Live at v1's address** (`/analytics/breakdowns?screen=a4-manpower`) on `GET /analytics/figures`, the same reply and the same role rule as v1. No rupee figure: the engine carries hours and counts, and the role rule (money for head, plant head, admin only) is untouched.

| Item                                                                      | Source                                  | v2      | Where in v2                                                                                                                                                              |
| ------------------------------------------------------------------------- | --------------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Three figures: Total Breakdowns, Total BD Hours, Team Members Tracked     | `kpis`                                  | same    | three figure tiles                                                                                                                                                       |
| Chart breakdowns done by each person                                      | `ch-a4-count`                           | same    | chart card                                                                                                                                                               |
| Table Manpower Table (9 columns, 14 rows), sortable                       | `tables[0]`                             | same    | table, sortable on every column, type chips (Team, Vendor), person is a chip                                                                                             |
| Table PM month-on-month by team member (pairs of rows: jobs, then hours)  | `tables[1]`                             | changed | one table for jobs and one for hours, each person on one row, aligned (the engine prints the second line one column to the left; v1 showed it under the wrong month)     |
| Table Specialization, category form                                       | `tables[2]`, `SpecializationCard`       | same    | table, scrolls sideways inside its card                                                                                                                                  |
| Specialization category / code toggle (code form says "Not computed yet") | `SpecializationCard`                    | same    | the same two-button toggle (By Category, By Fault Code) above the table; the code form says "Not computed yet", as v1 did (the engine sends no maintenance-code matrix)  |
| Specialization column names cut at 12 characters ("Turning Cen…")         | engine `LABEL_LIMIT`                    | same    | printed as the engine sent them, as v1 printed them; the frozen answer key pins the cut (full names would change the key: `later:` below)                                |
| Month-on-month breakdowns and hours handled, sortable                     | `tables[3,4]`                           | same    | two tables                                                                                                                                                               |
| Page title, "records to" date                                             | engine page title, `lede`               | changed | page title is now "Manpower" (the engine printed "Manpower Efficiency"); source line carries the records-to date                                                         |
| Group screen menu (log, then each screen by name)                         | `ScreenNav`                             | moved   | the shell rail and the section's tab row above the page; each screen is its own page                                                                                     |
| Dates DD-MM-YYYY                                                          | engine print                            | changed | DD-MMM-YYYY (UX-RULES 25); same day                                                                                                                                      |
| Not-computed notice                                                       | `NotComputed`                           | same    | the screen says "Not computed yet" when the engine has no figure (not "nothing to show")                                                                                 |
| Tables in pages of 50, a pager                                            | `PAGE_SIZE`                             | better  | 10 a page, search and sort on every column, `1–10 of N`                                                                                                                  |
| Every figure and cell the engine printed                                  | `pageContent`                           | same    | a completeness test holds the printed cells against the shown ones; `rowCount` and `truncated` are not shown (every row is)                                              |
| Charts: bars and tooltips                                                 | `KeyChart`                              | same    | chart card through the chart door, exact value on each bar and in the tooltip                                                                                            |
| The numbers of a chart in a table under it (v1 `Chart` toggle)            | `ui/chart/chart.tsx`                    | moved   | the plotted numbers (breakdowns done by each person) are the `# BD (Done By)` column of the Manpower table beside it, as on Bottleneck and Forecast Lab                  |
| "See the rows" under the page (a link, not a count)                       | `FigureDrill`, e2e analytics-breakdowns | same    | one page control, "Show the rows behind Manpower", opens every ticket the figure counted in the drawer (read in parts, so no cap and no "open the Breakdown log" detour) |
| An old `?drill=ticket:...` link                                           | `parseDrill`, `DrillTable`              | same    | lands on this screen with the same rows open in the drawer and the old parameter gone (ported e2e)                                                                       |
| The screen refreshes with the figures                                     | `useQuery` 30 s refetch                 | same    | the model is rebuilt whenever the figures refresh, and kept while a refresh loads or fails                                                                               |
| Machine, cell and person as plain text                                    | key tables                              | better  | a person is a chip that opens their drawer (the pages print names, not ids)                                                                                              |
| Who may open it                                                           | `canAnalytics`                          | same    | the server refuses a login that may not open analytics and the screen says so; not a rupee screen, no money shown                                                        |

### More intelligent

| Insight                                                                          | Source                    | Engine computes it        | v2                                                                    |
| -------------------------------------------------------------------------------- | ------------------------- | ------------------------- | --------------------------------------------------------------------- |
| Who handled the most breakdowns, with their share, and who put in the most hours | Manpower table            | yes (pick in the adapter) | built                                                                 |
| Spend per person's hours                                                         | hours times cost per hour | no                        | later: rupees per person, head, plant head, admin only (needs server) |
| Who covers each machine category (single point of failure)                       | Specialization            | the matrix, not the risk  | later: full category names and a coverage flag (needs server)         |

## ADR 0036 kit rules (ticket #753, sweep #706 batch D)

One row per kit rule, as ADR 0041 / 0043 map them. Nothing here becomes "not built". 2026-11-25. Rows from the builder's `docs/loop/handoff/753.md` and ticket #753.

| Rule                          | Status         | Where, or why not                                                                 |
| ----------------------------- | -------------- | --------------------------------------------------------------------------------- |
| R1 TileSet + ShowDetail       | done           | first 4 figures to `PageBody`, the rest under Show detail; 3 today, nothing folds |
| R6 Download Excel             | not applicable | not one of Bhavin's exports (ADR 0041)                                            |
| R11 readable / rupees / exact | done           | the sums and the team share total through `sumText`; under 1 lakh unchanged       |
| R20 RankedBars                | not applicable | no Pareto or ranked bar on this page in ADR 0043's map                            |

## ADR 0072 issues-first page (S10 Team, #886 ticket 7, 13 Dec 2026)

The page becomes four layers: verdict, Fix first, one chart with switches, "All the numbers" (closed). Nothing above is dropped; every item moves into a layer.

| Item                                                                                     | Source                         | v2     | Where in v2                                                                                                                                        |
| ---------------------------------------------------------------------------------------- | ------------------------------ | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Verdict: who handled the most breakdowns, the Why lines, records-to                      | `manpowerModel` verdict        | better | layer 1: the headline is the S10 wireframe's sentence with Fix first's breach counts; v1's answer leads the Why lines, the other two follow        |
| "Show the rows behind Manpower" page control                                             | `drillFor`                     | same   | under the verdict, unchanged                                                                                                                       |
| Three figures: Total Breakdowns, Total BD Hours, Team Members Tracked                    | `kpis`                         | moved  | "All the numbers", first row, with their yardsticks                                                                                                |
| Chart breakdowns done by each person (with "Show the numbers")                           | `ch-a4-count`                  | moved  | "All the numbers", as before; the same bars are also the explore chart's default switch "Breakdowns done"                                          |
| Manpower Table (type chips, person chips, sort, search) + its line                       | `tables[0]`, takeaway `people` | moved  | "All the numbers", unchanged                                                                                                                       |
| PM jobs and PM hours tables + their lines                                                | `tables[1]`                    | moved  | "All the numbers", unchanged                                                                                                                       |
| Specialization table with the category / fault-code toggle + its line                    | `tables[2]`                    | moved  | "All the numbers", toggle unchanged                                                                                                                |
| Month-on-month breakdowns and hours handled + their lines                                | `tables[3,4]`                  | moved  | "All the numbers", unchanged                                                                                                                       |
| Fix first: slow repairs, few hands, hidden load                                          | Manpower table, KPI cards      | better | layer 2: a card per measure where people stand at ≥2× the team figure (`fixFirstBreaches`, peers); the three heaviest in hours; green line if none |
| One chart with switches: breakdowns done, hours supporting, average repair time, PM jobs | Manpower table, PM jobs table  | better | layer 3: ranked bars, people at ≥2× the team lit, the rest grey; "Show the numbers" under it                                                       |

### More intelligent (ADR 0072)

| Insight                                                              | Source                                     | Engine computes it                               |
| -------------------------------------------------------------------- | ------------------------------------------ | ------------------------------------------------ |
| People whose average repair time is ≥2× the team's (3060.1 h ÷ 1279) | Manpower table `Avg MTTR`, KPI cards       | the breach rule (`fixFirstBreaches`), in the web |
| People who handled ≥2× the average breakdowns a person (1279 ÷ 14)   | Manpower table `# BD (Done By)`, KPI cards | same                                             |
| People whose support hours are ≥2× the average a person              | Manpower table `Hours (Supported)`         | same                                             |
| Trend breaches (worse than own last three months)                    | month-on-month tables                      | not used: the current month is partial (later)   |

## ADR 0150: page action slot, button tiers, machine kinds (15-Dec-2026)

| Item          | Source   | v2     | Where in v2                                                                                                                                                                 |
| ------------- | -------- | ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Page actions  | ADR 0150 | same   | "Show the rows behind" moved from under the verdict; now in the page action slot at the top right of the page, secondary buttons with their icons, same words, same targets |
| Machine chips | ADR 0150 | better | each machine chip wears its kind's icon and colour (turning, VMC, HMC, grinding, conventional, process, utility, DG, robot)                                                 |

## Bhaven's review row 72 (20 Dec 2026, ADR 0204)

| Item                                                                                                                                                                      | Source      | v2    | Where in v2                                                       |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- | ----- | ----------------------------------------------------------------- |
| The old page open, in its order: three figures, Breakdowns handled (done by), Manpower table, PM month on month, Specialization, # breakdowns and BD hours month on month | old page a4 | moved | straight under the verdict, no longer folded in "All the numbers" |
| Fix first and the switch chart                                                                                                                                            | ADR 0072    | kept  | below the old page                                                |

## Bhaven's review row 72, Specialization by fault code (21 Dec 2026, ADR 0218)

| Item                                        | Source      | v2    | Where in v2                                           |
| ------------------------------------------- | ----------- | ----- | ----------------------------------------------------- |
| Specialization "By Fault Code" (codeMatrix) | old page a4 | built | the Specialization toggle's second form, engine table |

## Notes inside their card (23 Dec 2026)

- 23 Dec (Nimish: a note "sandwiched between 2 tables"): the line that says what stands out sits inside its table's card,
  under the title, not loose between two cards. It names its measure and puts the figure beside its owner ("BD Hours (Done): X has
  88.08, 1.8× the average of the others"), and compares a person only with people who did some work. The tables' bars and
  totals are neutral, since work done is not a loss; the unlabelled running share left the table, which prints
  each person's "% of Total" itself.
