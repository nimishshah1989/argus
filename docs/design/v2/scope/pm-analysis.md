# PM analytics: coverage (ADR 0315)

New screen, no v1 page: Bhaven's row PM20 (22 Dec 2026), approved by Nimish on the card of 23 Dec. v2:
`screens/v2/pm-analysis/`, live at `/analytics/pm-analytics` (third tab under PM) for every role holding `pm.view`.

| Item                                | Source      | v2    | Where in v2                                                                                           |
| ----------------------------------- | ----------- | ----- | ----------------------------------------------------------------------------------------------------- |
| Checkpoints checked on each PM      | Bhaven PM20 | new   | "Each PM and its points" list, least complete first; tiles "Points ticked" and "PMs with points left" |
| Average time a PM takes             | Bhaven PM20 | new   | Tile "Average PM time", with how many PMs it stands on                                                |
| Average PM time by machine category | Bhaven PM20 | new   | "Average PM time by machine category" table; tile "Longest average by category"                       |
| Machines out of tolerance           | Bhaven PM20 | waits | Waits for the plant's reading limits (PM18, on hold by Bhaven)                                        |

- Design sweep, 29 Dec (polish only, nothing moved): both tables fill the page width like the tiles above them; "Points ticked" shows one decimal down the column ("99.0%"); the search box reads "Search machine or PM" so its prompt is not cut off.
