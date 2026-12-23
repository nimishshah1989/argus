# Park for later (`/analytics/park`), Bhaven's review 19 Dec 2026

Everything taken off the main screens in the review, kept unchanged and reachable. Nothing is deleted. Admin and maintenance head only.

| Item                                | Source                | v2  | Where in v2                                                                                  |
| ----------------------------------- | --------------------- | --- | -------------------------------------------------------------------------------------------- |
| Nudges (Action Center)              | Today tab row (row 3) | yes | Park list, opens `/analytics/today/action-center`; also Today's Action Center card (batch 2) |
| Owners (Team Focus)                 | Today tab row (row 3) | yes | Park list, opens `/analytics/today?screen=team-focus`                                        |
| My dashboard                        | Today tab row (row 3) | yes | Park for later tab, `/analytics/today/dashboards`                                            |
| Emergencies                         | Today tab row (row 3) | yes | Park for later tab, `/analytics/emergencies` (needs `emergency.close`)                       |
| Records to fix pill, Data checklist | top bar (row 26)      | yes | Park for later tab, `/analytics/today/checklist`                                             |
| Notification bell                   | top bar (row 22)      | yes | Park list, explained: it never opened a list; phone alerts are in the profile menu           |

## Off the menu (Nimish, 23 Dec 2026; ADR 0320)

| Item                          | Source        | v2  | Where in v2                                                                 |
| ----------------------------- | ------------- | --- | --------------------------------------------------------------------------- |
| Park for later menu entry     | review row 3  | yes | Off the menu for every role (Nimish, 23 Dec); `/analytics/park` still opens |
| My dashboard tab              | review row 3  | yes | Profile menu, first row, admin and head                                     |
| Emergencies tab               | review row 3  | yes | Settings, Records and system (needs `emergency.close`)                      |
| Data checklist tab            | review row 26 | yes | Settings, Records and system; also the header's records pill                |
| Shift KPIs item               | review row 59 | yes | Last item of the Breakdown explorer's row                                   |
| Open tickets past their clock | review row 15 | yes | On this page until the Desk's Open tab gets it (Desk thread's redesign PR)  |
| Every other item              | review        | yes | Unchanged on this page and at its own address                               |
