# Coverage: the menu of five questions (ADR 0072 decision 5, ticket 8 of #886)

The app frame, not a screen: wireframe S01 draws the rail and the header. Every old menu destination stays reachable.

| Item (old menu entry)                                                | Source (v1 file or spec line)         | v2    | Where in v2                                                                                                                     |
| -------------------------------------------------------------------- | ------------------------------------- | ----- | ------------------------------------------------------------------------------------------------------------------------------- |
| Today → Dashboard                                                    | `shell-data.ts` section `today`       | moved | What needs me now → Today                                                                                                       |
| Today → Action Center                                                | `shell-data.ts` section `today`       | moved | Folds into Today (ADR 0072 decision 3, ticket 4); still at its route, linked from the Dashboard, found by the search            |
| Today → Data checklist                                               | `shell-data.ts` section `today`       | moved | The header's pill: "N records to fix" counted from the engine's `data-checklist` figure, or "Data checklist" when there is none |
| Machines → Registers, Age, Footprint, OEM, Energy, Compare, Cell log | `shell-data.ts` section `machines`    | moved | Which machines hurt, each a tab                                                                                                 |
| Problems → Breakdown log, Problem analysis, Why-Why, Fix Finder      | `shell-data.ts` section `problems`    | moved | Why machines stop, each a tab, after the Breakdown explorer (MTTR and MTBF until ticket 5)                                      |
| Problems → BD % and PM, Category and cell, Shift KPIs, MTTR and MTBF | `shell-data.ts` section `problems`    | moved | Fold into the Breakdown explorer (ticket 5); until then on the breakdowns screen row and in the search                          |
| Problems → Manpower                                                  | `shell-data.ts` section `problems`    | moved | Is the team coping → Manpower                                                                                                   |
| Reliability & forecast → Bottleneck and forecast, Forecast Lab       | `shell-data.ts` section `reliability` | moved | ADR 0078 replaces this row: Bottleneck → Which machines hurt › Risk next; Forecast Lab → How the month went › Forecast          |
| People & money → Team Focus                                          | `shell-data.ts` section `people`      | moved | Folds into Today (ticket 4); the Team load entry points at Today; the page stays at its route and in the search                 |
| People & money → Money Matters (money roles only)                    | `shell-data.ts` section `people`      | moved | ADR 0078 replaces this row: How the month went › Money (money roles only, as before)                                            |
| Reports → Monthly, Annual, PM calendar                               | `shell-data.ts` section `reports`     | moved | How the month went; ADR 0078 moves PM calendar to Is the team coping › Planned work                                             |
| Guide                                                                | `shell-data.ts` section `guide`       | moved | The header's round "?" for every login; still in the search                                                                     |
| Desk                                                                 | `nav.ts`                              | same  | Foot of the rail                                                                                                                |

## ADR 0078: one tab row per question

Every page shows only its own question's tabs (`QuestionTabs` in `section-tabs.tsx`, placed by `place()`); the group rows
("Breakdowns screens", "Machines screens", "Screens in Reports", "Screens in Reliability & forecast") are gone. Every
route is unchanged, and the search still finds each page by its old name (`aka`), hinted with its new question.

| Item (old row or tab)                                                      | Source                            | v2      | Where in v2                                                                      |
| -------------------------------------------------------------------------- | --------------------------------- | ------- | -------------------------------------------------------------------------------- |
| Today's one tab (no row)                                                   | `shell-data.ts` section `today`   | changed | What needs me now: Inbox, Nudges (Action Center), Owners (Team Focus)            |
| Breakdowns row → MTTR and MTBF, BD % and PM, Category and cell, Shift KPIs | `live-frame.tsx` `ScreenTabs`     | moved   | Why machines stop → Breakdown explorer, one tab pressed on all four routes       |
| Breakdowns row → Problem analysis, Why-Why, Fix Finder, Breakdown log      | `live-frame.tsx` `ScreenTabs`     | moved   | Why machines stop → Problems, Why-Why, Fix Finder, Breakdown log                 |
| Breakdowns row → Manpower                                                  | `live-frame.tsx` `ScreenTabs`     | moved   | Is the team coping → Manpower                                                    |
| Machines row → Registers, Age, OEM, Compare, Footprint, Energy, Cell log   | `live-frame.tsx` `ScreenTabs`     | moved   | Which machines hurt → Machines, Age, OEM, Compare, Footprint, Energy, Cell moves |
| Reliability & forecast row → Bottleneck and forecast                       | `live-frame.tsx` `ScreenTabs`     | moved   | Which machines hurt → Risk next                                                  |
| Reliability & forecast row → Forecast Lab                                  | `live-frame.tsx` `ScreenTabs`     | moved   | How the month went → Forecast                                                    |
| Reports row → Monthly report, Annual report                                | `live-frame.tsx` `ScreenTabs`     | moved   | How the month went → Monthly, Annual                                             |
| How the month went → PM calendar                                           | `shell-data.ts` section `reports` | moved   | Is the team coping → Planned work                                                |
| Is the team coping → Money Matters (money roles only)                      | `shell-data.ts` section `people`  | moved   | How the month went → Money (money roles only, as before)                         |
| Is the team coping → Team load (pointed at Today)                          | `shell-data.ts` section `people`  | moved   | Stays the Today side card (ADR 0078 decision 4); no tab points into Today        |
| One machine's page (no tab pressed)                                        | `live-frame.tsx` `ScreenTabs`     | better  | Which machines hurt row, Machines pressed                                        |

## ADR 0086: seven floor words (nothing dropped)

| Screen (route)                                                     | Was under (ADR 0078)     | Now under (ADR 0086)                             |
| ------------------------------------------------------------------ | ------------------------ | ------------------------------------------------ |
| Dashboard / Inbox (`/analytics/today`)                             | What needs me now        | Today › Inbox                                    |
| Action Center (`/analytics/today/action-center`)                   | What needs me now        | Today › Nudges                                   |
| Team Focus (`/analytics/today?screen=team-focus`)                  | What needs me now        | Today › Owners                                   |
| Data checklist (`/analytics/today/checklist`)                      | header pill              | header pill (unchanged)                          |
| Machines register (`/analytics/machines`)                          | Which machines hurt      | Machines › Machines                              |
| One machine's page (`/analytics/machines/:id`)                     | Which machines hurt      | Machines (opens from a name)                     |
| Age (`?screen=a8-age`)                                             | Which machines hurt      | Machines › Age                                   |
| OEM (`?screen=oem-analytics`)                                      | Which machines hurt      | Machines › OEM                                   |
| Bottleneck and forecast (`/analytics/forecast-scorecard`)          | Which machines hurt      | Machines › Risk next                             |
| Compare (`?screen=compare`)                                        | Which machines hurt      | Machines › Compare                               |
| Footprint (`?screen=a7-footprint`)                                 | Which machines hurt      | Machines › Footprint                             |
| Energy (`?screen=a5-energy`)                                       | Which machines hurt      | Machines › Energy                                |
| Cell change log (`?screen=cell-change-log`)                        | Which machines hurt      | Machines › Cell moves                            |
| Breakdown log (`/analytics/breakdowns`)                            | Why machines stop (last) | Breakdowns › Breakdown log (first)               |
| MTTR and MTBF, BD % and PM, Category and cell, Shift KPIs          | Why machines stop        | Breakdowns › Breakdown explorer                  |
| Problem analysis (`?screen=a10-problems`)                          | Why machines stop        | Breakdowns › Problems                            |
| Why-Why (`?screen=a6-why-why`)                                     | Why machines stop        | Breakdowns › Why-Why                             |
| Fix Finder (`?screen=fix-finder`)                                  | Why machines stop        | Breakdowns › Fix Finder                          |
| PM calendar (`/analytics/pm`)                                      | Is the team coping       | PM › Planned work                                |
| (spares screens, built by the spares thread)                       | none yet                 | Spares (hidden until a page exists)              |
| Manpower (`/analytics/breakdowns?screen=a4-manpower`)              | Is the team coping       | Team › Manpower                                  |
| Manpower planner (`/analytics/planner`, ADR 0100)                  | Is the team coping       | Team › Manpower planner                          |
| Monthly report, Annual report (`/analytics/reports`)               | How the month went       | Reports › Monthly, Annual                        |
| Money Matters (`/analytics/cost`, money roles only)                | How the month went       | Reports › Money                                  |
| Forecast Lab (`/analytics/forecast-scorecard?screen=forecast-lab`) | How the month went       | Reports › Forecast                               |
| Guide (`/analytics/guide`)                                         | header "?"               | profile menu, top right (Bhaven's review row 21) |
| Desk, Live board, Floor, Settings                                  | foot of rail / own rail  | unchanged                                        |

`shell-data.test.ts` still fails if any analytics route sits under no entry.

Bhaven's review (19 Dec 2026): Today keeps one tab; Action Center and Team Focus stay under Today without a tab; My dashboard, Emergencies and the Data checklist moved to Park for later (`/analytics/park`, admin and head).

## Park for later off the menu (Nimish, 23 Dec 2026; ADR 0320)

| Item                   | Source        | v2  | Where in v2                                                 |
| ---------------------- | ------------- | --- | ----------------------------------------------------------- |
| Park for later entry   | review row 3  | yes | Off the menu and search; `/analytics/park` opens by address |
| My dashboard           | ADR 0122      | yes | Profile menu (admin, head)                                  |
| Emergencies, checklist | ADR 0185, r26 | yes | Settings, Records and system                                |
| Shift KPIs             | review row 59 | yes | Breakdown explorer's second row, last                       |
