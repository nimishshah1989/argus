# PM day: coverage (ADR 0317)

New screen, no v1 page: Bhaven's row PM32 (22 Dec 2026), approved by Nimish on the card of 23 Dec. v2:
`screens/v2/pm-day/`, live at `/analytics/pm-day/:day` for every role that reads the planned PM dates. It opens from a day
of the PM calendar, whose tab stays marked.

| Item                                             | Source      | v2    | Where in v2                                                               |
| ------------------------------------------------ | ----------- | ----- | ------------------------------------------------------------------------- |
| Press a day on the calendar                      | Bhaven PM32 | new   | A day's number or empty space on "Planned work"                           |
| Every PM of the day: machine, person, type, time | Bhaven PM32 | new   | "PMs of the day"; "Time not set" until the PM types bring a standard time |
| Each person against their working hours          | Bhaven PM32 | new   | "People and their hours", one bar each                                    |
| Free hours, per person and for the team          | Bhaven PM32 | new   | Beside each bar; tile "Free hours, team"                                  |
| Add or move a PM into the free space             | Bhaven PM32 | new   | "Put a PM on this day"; "Put on a PM" beside a free person                |
| Hours per person                                 | Bhaven 68   | waits | Not given yet: the roster's shift, else the plant's, and the page says so |

- 23 Dec (live demo check): a PM closed on another day stays in the list, because the plan is measured against that day,
  and shows the day it was done. It no longer counts in the four tiles, and the people who were on it read as free.
