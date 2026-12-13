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
| Reliability & forecast → Bottleneck and forecast, Forecast Lab       | `shell-data.ts` section `reliability` | moved | How the month went, the last two tabs                                                                                           |
| People & money → Team Focus                                          | `shell-data.ts` section `people`      | moved | Folds into Today (ticket 4); the Team load entry points at Today; the page stays at its route and in the search                 |
| People & money → Money Matters (money roles only)                    | `shell-data.ts` section `people`      | moved | Is the team coping → Money Matters (money roles only, as before)                                                                |
| Reports → Monthly, Annual, PM calendar                               | `shell-data.ts` section `reports`     | moved | How the month went                                                                                                              |
| Guide                                                                | `shell-data.ts` section `guide`       | moved | The header's round "?" for every login; still in the search                                                                     |
| Desk                                                                 | `nav.ts`                              | same  | Foot of the rail                                                                                                                |

## ADR 0076: one tab row per question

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
| Is the team coping → Team load (pointed at Today)                          | `shell-data.ts` section `people`  | moved   | Stays the Today side card (ADR 0076 decision 4); no tab points into Today        |
| One machine's page (no tab pressed)                                        | `live-frame.tsx` `ScreenTabs`     | better  | Which machines hurt row, Machines pressed                                        |
