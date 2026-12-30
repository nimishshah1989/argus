# Coverage: Data Checklist (v2, `screens/v2/data-checklist/`)

Built from `screens/analytics/DataChecklist.tsx` and `checklist-view.ts` (both deleted in the PR that made this screen
live), their unit tests (`checklist-view.test.ts`, the checklist half of `today-tabs.test.ts`), `e2e/analytics.spec.ts`
(the Today journey) and the engine figure `data-checklist` (`packages/domain/src/analytics/data-checklist.ts`, 16
groups). First listed in `scope/batch1.md` §3. The live adapter is DC-1 (#572, ADR 0017); going live is DC-2 (#578, ADR
0019).

**Live (DC-2).** The screen is at `/analytics/today/checklist` (v1's address, a tab of Today) on the engine's
`data-checklist` figure from `GET /analytics/figures`, the reply v1 read, through `ModelPage` and the seam: it refreshes
with the figures and keeps the page on screen while a refresh loads or fails. The gallery keeps the approved fixture
(`frozen`).

| Item                                                                       | Source                            | v2      | Where in v2                                                                                                                                                            |
| -------------------------------------------------------------------------- | --------------------------------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| "Still to do" total                                                        | `checklist-view.ts`               | changed | "Records to fix" key figure; the same count (one per engine item, a machine missing 3 things = 3)                                                                      |
| Count in the breakdown log                                                 | `SECTION_LABELS.log`              | same    | "Breakdown log" key figure                                                                                                                                             |
| Count in the machine records                                               | `SECTION_LABELS.machines`         | same    | "Machines and utilities" key figure                                                                                                                                    |
| Count in the analysis (Why-Why)                                            | `SECTION_LABELS.analysis`         | same    | "Analysis" key figure                                                                                                                                                  |
| Groups ranked by size                                                      | `DataChecklist.tsx` `ranked`      | changed | parts of the data ranked by gaps, then checks (ADR 0017)                                                                                                               |
| A check's action ("Open the entries") opens the rows behind it             | `GroupCards` fix link             | same    | opens the rows behind the check through the address (`?drawer=figure:`); before, it read the drill context from outside the shell and did nothing (link check, 30 Dec) |
| Check: breakdown date missing or invalid (`bd_date`)                       | `data-checklist.ts` 66            | same    | a check card in Breakdown log when it fails, a passing sentence when not                                                                                               |
| Check: machine id not found (`bd_mach`)                                    | 67                                | same    | a check card; its records print `—`, never a raw id (ADR 0017)                                                                                                         |
| Check: downtime hours missing, NO-DT excepted (`bd_hrs`)                   | 68                                | same    | a check card; the engine's own rule, so NO-DT stays excepted                                                                                                           |
| Check: maintenance code missing (`bd_code`)                                | 69                                | same    | a check card; the engine's own field                                                                                                                                   |
| Check: Done By missing (`bd_done`)                                         | 70                                | same    | a check card                                                                                                                                                           |
| Check: problem description missing (`bd_prob`)                             | 71                                | same    | a check card                                                                                                                                                           |
| Check: shift missing (`bd_shift`)                                          | 72                                | same    | a check card                                                                                                                                                           |
| Check: Observed By missing (`bd_obs`)                                      | 73                                | same    | a check card, marked "Check" (no figure uses it, ADR 0017 (d))                                                                                                         |
| Check: Electrical / Mechanical type missing (`bd_em`)                      | 74                                | same    | a check card, marked "Check" (ADR 0017 (d))                                                                                                                            |
| Check: 4+ days with no log entries; log not updated in 2+ days (`log_gap`) | `gapItems` 81–120                 | same    | a check card; each gap is a record whose dates print as text                                                                                                           |
| Check: long breakdown with no Why-Why (`ww`)                               | `whyWhyItems` 123–135             | same    | a check card in Analysis                                                                                                                                               |
| Check: purchase date or year missing (`mc_age`)                            | 176                               | same    | a check card in Machines and utilities                                                                                                                                 |
| Check: length and width missing (`mc_dim`)                                 | 177                               | same    | a check card                                                                                                                                                           |
| Check: power / kVA missing (`mc_pw`)                                       | 178                               | same    | a check card                                                                                                                                                           |
| Check: cell missing (`mc_cell`)                                            | 183                               | same    | a check card                                                                                                                                                           |
| Check: location missing (`mc_loc`)                                         | 184                               | same    | a check card                                                                                                                                                           |
| Every open item listed (first 20, then "show all")                         | `GroupCards`                      | better  | one "Records to fix" table, every item, 10 a page, search, filter by part, sorted by how long it has been open                                                         |
| Each breakdown item names its date and machine                             | `data-checklist.ts` 64            | same    | the record's machine chip and its text keeps the date (`10-Nov-2026 · downtime hours missing`)                                                                         |
| Drill to the tickets behind the breakdown gaps                             | `FigureDrill`; `drillIds` 222–227 | same    | the page's own control under the verdict, "Show the rows behind Data checklist", opens those tickets in the drawer; a gap check's "Open the entries" opens the same    |
| "Nothing to fix" state                                                     | `EmptyState`                      | same    | "everything is ready" under the title; every check in the passing list                                                                                                 |
| As-of date                                                                 | lede                              | same    | the verdict's context and the source line (DD-MMM-YYYY)                                                                                                                |
| "Not computed yet"                                                         | `DataChecklist.tsx` 177           | same    | the screen says "Not computed yet" when the engine has no figure (not "nothing to show")                                                                               |
| Loading, error with Retry                                                  | `NotReady`                        | same    | the kit's states inside the shell, under the screen's title                                                                                                            |
| Offline state                                                              | `viewState`                       | same    | the kit's offline state (a lost connection is "offline", not "error")                                                                                                  |
| Exact counts kept for 1,000+ items (Indian grouping)                       | `grouped()`                       | same    | every count printed with `en-IN` grouping                                                                                                                              |
| The tab in Today's row of screens                                          | `shell-data.ts`, `TodayTabs`      | same    | the same tab, the same address                                                                                                                                         |
| Who may open it                                                            | `canAnalytics`                    | same    | the server refuses a login that may not open analytics and the screen says so; no money on this screen                                                                 |

New in v2: an owner per part of the data (a role, ADR 0017 (a)), how long each record has been open, which figure each
gap changes, and the checks that pass. The fixture's invented checks (end time, machine type, PM readings…) are not on
the live screen: the engine does not compute them. Change against last week has no earlier run to compare (ADR 0017 (c)).

## ADR 0036 kit rules (ticket #750, sweep #706 batch A)

One row per kit rule, as ADR 0041 / 0043 map them. Nothing here becomes "not built". 2026-11-25. Rows from the builder's `docs/loop/handoff/750.md` and ticket #750.

| Item                                           | v2                                                 | Where in v2                                                                                 |
| ---------------------------------------------- | -------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| The four count tiles (ADR 0036 R1)             | changed                                            | the four counts go through TileSet; when all four are 0 the kit prints one line naming them |
| Download Excel of the gaps table (ADR 0036 R6) | not applicable: not in Bhavin's exports (ADR 0041) | no Download Excel on this page                                                              |

## Problem Analysis's cleaning tables (ADR 0072 decision 7, ticket #886 t6, 13-Dec-2026)

ADR 0072 moves three cleaning sections from Problem Analysis to this page. They are built by Problem Analysis's own adapter
from the same figures reply and drawn by the same component, so they behave as they did there. The approved S16 layout
above is unchanged; the new section sits after "Records to fix" and before "Already trusted".

| Item                                                                    | v2    | Where in v2                                                                                                        |
| ----------------------------------------------------------------------- | ----- | ------------------------------------------------------------------------------------------------------------------ |
| Entries the system could not place: 6 columns, every row, Accept column | moved | "Problem groups to tidy": same table, search, sort, machine chips, the chosen word of the flattened drop-down      |
| Words not yet recognised: 5 columns, every row                          | moved | same section, same table                                                                                           |
| Problem-group keyword list, read-only (Order, Keywords, Remove)         | moved | same section, in a panel with the same read-only note                                                              |
| The section when Problem Analysis is not computed                       | new   | left out; the checklist itself is unaffected                                                                       |
| Gallery                                                                 | new   | `/gallery?view=v2-data-checklist` adds the tables from the frozen 11-Nov answer; the approved fixture is untouched |

## ADR 0150: page action slot, button tiers, machine kinds (15-Dec-2026)

| Item          | Source   | v2     | Where in v2                                                                                                                                                                 |
| ------------- | -------- | ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Page actions  | ADR 0150 | same   | "Show the rows behind" moved from under the verdict; now in the page action slot at the top right of the page, secondary buttons with their icons, same words, same targets |
| Machine chips | ADR 0150 | better | each machine chip wears its kind's icon and colour (turning, VMC, HMC, grinding, conventional, process, utility, DG, robot)                                                 |

## Notes inside their card (23 Dec 2026)

- 23 Dec (Nimish: a note "sandwiched between 2 tables"): the line that says what stands out sits inside its table's card,
  under the title, not loose between two cards.
