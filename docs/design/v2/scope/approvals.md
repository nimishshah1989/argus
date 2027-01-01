# Settings › Approvals (S87)

New page, nothing in v1 to carry over. Wireframe `design/wireframes/S87-approvals.html`, approved by Nimish on 29 Dec 2026 at 07:24Z ("Approve all four"). Storage and rules are in ADR 0349.

| Item                                | Source | v2    | Where in v2                                                                                   |
| ----------------------------------- | ------ | ----- | --------------------------------------------------------------------------------------------- |
| Five switches, all off at start     | S87    | new   | "You can turn these on": change, why, who approves, On switch; only `people.access_map` flips |
| 2-day rule, withdraw                | S87    | new   | Line under the switches                                                                       |
| Changes waiting                     | S87    | new   | "Changes waiting for approval", with Approve / Refuse / Withdraw as the reader may            |
| Decided in the last 30 days         | 0349   | new   | Below the waiting list, with who decided and when                                             |
| Built-in approvals (six, no switch) | S87    | new   | "Always on, built in (no switch)"                                                             |
| Page explanation box (S84)          | S84    | later | Its three lines ship here; the Settings frame draws them once PR 1219 is merged               |

## Follow-up (29 Dec 2026)

| Item                         | Source              | v2  | Where in v2                                                                                     |
| ---------------------------- | ------------------- | --- | ----------------------------------------------------------------------------------------------- |
| Access switch with one admin | coordinator, 29 Dec | new | Switch stays off and says why ("Needs a second admin…") while the plant has one admin           |
| Spares stock file            | ADR 0349            | new | "Upload that replaces existing rows" also holds a stock file that changes a known spare's stock |

## Who signs requests (S96, 1 Jan 2027)

| Item                  | Source                          | v2    | Where in v2                                                                            |
| --------------------- | ------------------------------- | ----- | -------------------------------------------------------------------------------------- |
| Approval steps        | Nimish, 1 Jan (leave ask), 0430 | new   | One card per request kind live on main: steps in order, who may sign, only over N days |
| Leave types           | ADR 0431                        | new   | Name, days a year (blank = not counted), leave year starts January or April            |
| Travel, expense steps | ADR 0430                        | later | Shown when each kind ships (travel: see below)                                         |

## Travel claims (1 Jan 2027, ADR 0420)

| Item                    | Source | v2  | Where in v2                                                                 |
| ----------------------- | ------ | --- | --------------------------------------------------------------------------- |
| Who signs travel claims | S97    | new | "Who signs requests" shows Travel claims under Leave requests (same editor) |

## Polish, 1 Jan 2027 (Nimish approved the new look, card 12:10 UTC)

| Item                         | Source               | v2   | Where in v2                                                                      |
| ---------------------------- | -------------------- | ---- | -------------------------------------------------------------------------------- |
| Who signs fields on a laptop | Nimish, 1 Jan polish | same | step and leave-type fields sized to their content, not stretched across the page |
