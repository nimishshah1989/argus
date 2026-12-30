# PM types and plans: coverage

The PM setup page under Settings > PM types and plans (`apps/web/src/screens/v2/pm-types/`, live at
`/settings/pm-types`). This file starts with the design sweep of 29 Dec 2026; the page's build is recorded in
ADR 0278 and its pull requests.

| Item                              | Source         | v2   | Where in v2                                          |
| --------------------------------- | -------------- | ---- | ---------------------------------------------------- |
| Pick a machine type, see its PMs  | ADR 0278       | same | type buttons, then "PMs of <type>"                   |
| What comes next on each machine   | ADR 0278       | same | the machines card with its search                    |
| Upload PM types and PM checklists | ADR 0345 (S83) | same | the two upload buttons, now side by side on one line |

## Design sweep, 29 Dec 2026

Polish only (Nimish, 29 Dec 23:27 IST: "fix this cosmetic stuff", nothing moves): the two upload buttons sit side by
side instead of one under the other. Nothing on this screen was moved, renamed, added or removed.

- 30 Dec (design sweep round 4, polish only): on a computer the "Minutes it takes" box is sized for a few digits, not the whole form width. Nothing moved or removed.
