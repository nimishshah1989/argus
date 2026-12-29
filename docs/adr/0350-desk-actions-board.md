# 0350 — The Desk's Actions board: the Action Center's asks, with their own right

Date: 29 Dec 2026 · Thread "Make setup simpler from Bhaven's call". Nimish agreed (08:40Z) that supervisors should lose Analytics. The Action Center sits inside Analytics, so it would go with it. On a decision card he chose an Actions tab on the Desk (08:51Z), asked for cards instead of long rows, and approved the board drawing S88 (08:53Z, "Approve, build it").

## Decision

1. **A new right, `actions.board`** (module `actions`, view). The built-in Supervisor, Head, Plant head and Admin levels hold it. On the People page it is a Desk sub-right, "Actions board". `canActionsBoard` is true for `actions.board` **or** `analytics.view`, so every level that reached these items through the Action Center still does.
2. **One new read, `GET /api/v1/desk/actions`.** It answers with the Action Center board (good news left out), the month's Team Focus actions (from the kept figures run, with no money), and that month's Team Focus notes. It never returns the rest of the figures, so a level without Analytics sees only what it can act on.
3. **The writes behind "Give to someone" accept either right.** These are the nudge answer and reopen, accepting a nudge into a ticket (which still needs `canRaise` too), and the Team Focus notes read and write. Nothing else in Analytics changes.
4. **The board is a Desk tab, `/desk/actions`, after Chat.** It shows four counts, then up to six columns: Waiting on you (approvals), Given to you, Fix now, Check soon, Decide, Plan ahead. The columns are sorted from each item's tone. An empty column is hidden. Each card shows the machine, what happened, hours a month, who has it, and one button. It carries no trends, risk scores, rupees or good news; those stay in Analytics' Action Center. The tab has no count badge.

## Why

- Supervisors hand out repeat-fault work today. If Analytics went off without this board, nobody below a head could do that.
- The Action Center's own reads return plant-wide figures. A separate read keeps "Analytics off" meaningful.
- A Desk tab keeps the work beside the tickets. It is the same board look as the PM tab, which the plant already uses.

## Consequences

- The route count rises by one (353).
- The Desk tab pins in the gallery list Actions.
- A plant-made level that had neither right gains nothing. An admin ticks "Actions board" for it on the People page.
- Cosmos changes nothing on release. Its supervisors keep Analytics until an admin switches it off. The board is there for them once that happens.
