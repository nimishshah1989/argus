# Floor phones: coverage (S76–S80, ADR 0340)

No v1 page: Floor phones are new. The source compared is the five wireframes Nimish approved as drawn on 29 Dec 2026
04:03 UTC (`design/wireframes/S76`–`S80`). v2: `screens/v2/floor-phones/`, live at `/analytics/floor-phones` (Team ›
Floor phones) and `/gate-codes` (the code screen, outside `/floor` so the SOS button stays off it).

| Item (wireframe)                                                       | Source | v2   | Where in v2                                                                                   |
| ---------------------------------------------------------------------- | ------ | ---- | --------------------------------------------------------------------------------------------- |
| Tiles: on shift, protected, need a look, no phone linked               | S76    | same | Live page, top                                                                                |
| Problems first, each with what happened, why it may be, Open log       | S76    | same | "Need a look" cards; quiet phones read "Stopped reporting at HH:MM", never an accusation      |
| Everyone table, filter by shift and cell                               | S76    | same | Everyone card                                                                                 |
| People with no phone linked, with Link phone                           | S76    | same | Last rows of the Everyone table                                                               |
| Download Excel for a period (By day + Log sheets)                      | S76    | same | Page action Download Excel and the Excel card (this month by default)                         |
| A person's day: figures, shift bar, log lines, flagged lines in bold   | S77    | same | Person page; ‹ › moves a day                                                                  |
| Notes on a log line (log itself never edited)                          | S77    | same | Add note on each line; notes are new lines                                                    |
| Phone card: model, Android, app version, linked by/when, Unlink        | S77    | same | Person page; Unlink asks once more on the page, no browser pop-up                             |
| Last 30 days counts                                                    | S77    | same | Counts and minutes: each stopped-reporting alert counts from the last report until it cleared |
| Excel for this person and day                                          | S77    | same | Person page action                                                                            |
| Link a phone: QR, typed code, 10-minute countdown, new code            | S78    | same | Link page                                                                                     |
| Page says when it links                                                | S78    | same | Says "Linked" with the phone check, then goes back to the log after 4 seconds                 |
| What opens on the floor: SMS, camera, company apps, web addresses      | S79    | same | Rules page                                                                                    |
| Break length, automatic phone area                                     | S79    | same | Rules page                                                                                    |
| Who is told and when (quiet minutes, exit code, protection off, roles) | S79    | same | Rules page                                                                                    |
| Code key, make a new key                                               | S79    | same | Rules page; asks once more on the page                                                        |
| Code screen: Entry / Break / Exit, big QR changing every 30 s          | S80    | same | `/gate-codes`, full screen, keeps the screen awake, says when offline or unlinked             |
| Pair a TV or tablet as a code screen; list and unlink screens          | S80    | same | Code screens page (from the Live page action)                                                 |
| App version on the live list, older builds tagged                      | added  | same | Everyone table, "App version" column; a phone older than the newest one seen is tagged        |
| Supervisors never see which apps a worker opened                       | rule   | same | No app names anywhere on these pages or in the Excel                                          |
