# Work flow: coverage (ADR 0110, ADR 0111)

New screen, no v1 page. Route `/analytics/work-flow`, for supervisor and above (the server's `canAnalytics`). Spec: the Work Flow page of Bhavin's tool (`renderFlow`, v10.5.6), which ADR 0083 makes the reference. Screens approved by Nimish in the project thread on 15 Dec 2026, 06:20Z ("you have my approvals for all screen").

| Item                                                        | Source                 | v2        | Where in v2                                                          |
| ----------------------------------------------------------- | ---------------------- | --------- | -------------------------------------------------------------------- |
| Month picker                                                | his page               | built     | Toolbar: months with a live breakdown, newest first                  |
| Download the month to Excel                                 | his page               | built     | Toolbar: people by day, breakdowns raised, exact minutes             |
| What needs a look now                                       | ADR 0110 §7            | new       | First card: not started, paused, waiting for production, slow starts |
| Right now: on what, paused and why, handback                | ADR 0110 §7            | new       | "Right now" panel, four lists, each ticket opens on the Desk         |
| Raised, response, hands-on, paused, hours, crew             | his 8 KPIs             | built     | Figure tiles, each says how many rows it was read from               |
| Where the downtime goes                                     | his page               | built     | One stacked bar with minutes and shares                              |
| Who was engaged (people by day)                             | his page               | built     | Heat grid in name order; over-4 h days hatched; press opens the day  |
| The day: a bar per person 00-24, breakdown lines            | his page               | built     | Day view under the grid; red dashed line per breakdown raised        |
| Breakdowns raised while someone had nothing logged          | his page               | built     | "When a breakdown was raised" (three groups) and a mark on the cell  |
| When complaints come (weekday by hour)                      | his page               | built     | Heat table, weekday by hour                                          |
| Who fixes what                                              | his page               | built     | Person by problem type table                                         |
| Workload                                                    | his page               | built     | Hours, jobs and over-4 h columns of the people grid                  |
| Longest to start                                            | his page               | built     | Table, not-started jobs say so                                       |
| Why paused                                                  | his page               | built     | Reason table with the plant's labels                                 |
| Day by day: breakdowns raised (bars) vs hours logged (line) | catalogue pattern 3    | new       | Combo chart; press a day to open it                                  |
| Shift bands on the day ruler                                | catalogue pattern 7    | new       | Shift names from plant settings above the 00-24 ruler                |
| Top-50% shading, bar in number cell, running %              | catalogue drill recipe | new       | Longest to start and Why paused tables                               |
| Sort people by hours logged                                 | his page               | not built | ADR 0110 §4: nothing ranks people                                    |
| Assigned actions, the owner's side                          | ADR 0111               | new       | Desk, Mine: "Assigned to you", Done / Not done yet with a note       |
| Menu entry under Team                                       | ADR 0086 menu          | built     | Third tab under Team, after Manpower planner                         |

## ADR 0150: page action slot, button tiers, machine kinds (15-Dec-2026)

| Item          | Source   | v2     | Where in v2                                                                                                                                                                                        |
| ------------- | -------- | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Page actions  | ADR 0150 | same   | Download Excel moved from the middle of the month toolbar to its right end; now in the page action slot at the top right of the page, secondary buttons with their icons, same words, same targets |
| Machine chips | ADR 0150 | better | each machine chip wears its kind's icon and colour (turning, VMC, HMC, grinding, conventional, process, utility, DG, robot)                                                                        |

## Bhaven's review row 70 (20 Dec 2026, ADR 0204)

| Item                                                                                        | Source       | v2  | Where in v2                                                                                         |
| ------------------------------------------------------------------------------------------- | ------------ | --- | --------------------------------------------------------------------------------------------------- |
| One person's work flow: their hours by day, their day timeline, their row of Who fixes what | new (row 70) | new | Work flow with `?person=`, opened from "Their work flow" on a person's page; "Whole team" goes back |

## Bhaven's review rows 69 and 71 (20 Dec 2026, ADR 0211)

| Item                                                          | Source          | v2        | Where in v2                                                      |
| ------------------------------------------------------------- | --------------- | --------- | ---------------------------------------------------------------- |
| The old figures in the old order (averages, jobs handed over) | his page        | built     | Figures panel                                                    |
| Workload per person                                           | his page        | built     | Table after the fixes, and on a person's work flow               |
| Day colour full at 8 hours                                    | his page        | built     | People grid                                                      |
| Sort people by hours logged                                   | his page        | not built | ADR 0110 §4 still holds; Nimish to decide (ADR 0211)             |
| Work flow analysis inside Manpower                            | Bhaven's row 71 | same      | One copy: Work flow tab under Team, a person's page opens theirs |

## Bhaven's review row 69, Sort (21 Dec 2026, ADR 0218)

| Item                              | Source   | v2    | Where in v2                                                          |
| --------------------------------- | -------- | ----- | -------------------------------------------------------------------- |
| Sort people: Name or Hours logged | his page | built | Who was engaged panel; orders the grid and Workload; Name is default |

- Design sweep, 29 Dec (polish only, nothing moved): the month picker reads "Dec 2026" (was "2026-12"); the Hours logged figure carries its unit ("42.9 h").
- Design sweep round 2, 29 Dec: the Workload, Longest to start and Why paused tables fill their cards; "When a breakdown was raised" reads "Everyone was busy: 6 breakdowns…".
- 30 Dec (design sweep round 5, polish only): on a computer Who was engaged shows every day of the month (it stopped at day 23 behind a sideways scroll); with nothing raised or logged, Day by day and When complaints come say so in words. Nothing moved or removed.
- 30 Dec (design sweep round 6, polish only): the plain tables (Who fixes what, Workload, Longest to start, Why work was paused) print figure columns on the right in the number face, and every Waited bar is one length so rows line up. Nothing moved or removed.
