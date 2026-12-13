# Coverage: nothing the plant had is lost (Nimish, 20 Nov 2026)

Every v2 screen PR carries this table in its body and in `docs/design/v2/scope/<screen>.md`. It is built
from the v1 screen, its e2e spec and its section of `docs/spec/SPEC.md`, before any design, and re-checked at the end.

| Item (figure, column, filter, chip, sort, drill, export, explanation, state, link, role-dependent view) | Source (v1 file or spec line) | v2  | Where in v2 |
| ------------------------------------------------------------------------------------------------------- | ----------------------------- | --- | ----------- |

- **What `pnpm quality:pr` reads (Q16).** It applies when the PR changes a non-test `.tsx` file under
  `apps/web/src/screens/v2/<screen>/`. It reads the `## Coverage` section of the body and each
  `docs/design/v2/scope/<screen>.md` in the diff, and in them every table whose header has a column named exactly
  `v2` (any case). A table needs at least one data row. A row whose `v2` cell says MISSING or DROPPED fails unless
  that cell, or the last cell of the row, ends with `Nimish said yes: <date>` (`2026-11-21` or `21 Nov 2026`). The
  other columns (Item, Source, Where in v2) and any table without a `v2` column, such as **More intelligent**, are
  not read. The check proves the table exists and is clean, not that it is true.
- **v2 column:** `same` (same figure, same meaning), `moved` (now in the drawer, a tooltip, another card: say where),
  `better` (same item, more detail or smarter), `MISSING`, `DROPPED`. A renamed or recomputed figure is `changed` and
  needs a line saying why it still means the same thing.
- `MISSING` and `DROPPED` block the PR unless the row says `Nimish said yes: <date>`. The builder never decides.
- A second table, **More intelligent**, lists what the screen now says that v1 could not (rank, peer or fleet
  comparison, trend break, repeat cause, forecast, early warning, rupee impact, confidence), each with its data source
  (a table in `docs/DATA-MAP.md` or an engine figure) and whether the engine computes it already.
- The orchestrator reads the table against the v1 file and spec itself. A builder's "nothing is missing" is a claim, not
  evidence.

## What goes in a builder's brief and in the PR body (a checklist)

- Coverage table filled; MISSING rows listed at the top of the PR under "What must be decided".
- PR body has every line CI checks: Q1 to Q16 each `pass`, `n/a — reason` or `fail — finding` (never `pending`),
  `Large PR:`, `Tests removed:`, `No parity: <10+ characters>` (gallery-only PRs), what changed for a user, how to try it.
- Light checks (CLAUDE.md, Git): `pnpm format:check`, `lint`, `typecheck`, `ui:check`, `pii:scan`, `changelog:check`, the
  tests you touched; Prettier on every file edited by script.

## Screens live with items not built

Rows here are shipped screens that still lack an item of the source page. Full rows: `docs/design/v2/scope/<screen>.md`.

| Screen | Item                                                                     | Source                       | v2                                                                                                                                                                     | Where in v2                                                    |
| ------ | ------------------------------------------------------------------------ | ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| S18    | Rupees of lost output (Downtime card) and the amount to claim (OEM card) | answer key KPIs 3 and 4      | DROPPED (ADR 0051 §1, A5): the claim waits for Bhavin (N12); the lost-output line is **Assumed**. Nimish's written yes still needed for both                           | none: the engine prints no rupees for `oem-analytics`          |
| S18    | Cause picker: a person decides each young-machine breakdown's cause      | answer key table 4, ADR 0051 | not built yet: ticket #815 (OEM-4). Live since #840 with the Cause column hidden, though the Guide (`analytics.guide.oem.body1`) promises "the cause a person decided" | #815 draws the column for everyone and the picker for A3 roles |

## Issues-first Today: one action inbox (ADR 0069 decisions 1, 3 and 6; #886 ticket 4)

S01 (Today, `screens/v2/dashboard`) gets the one action inbox. S02 (Action Center) and S17 (Team Focus) keep their pages and routes in this PR: they hold the writes (acknowledge, snooze, resolve, reopen, accept to a ticket; assign, status, owner, note) and tables (risk, people load, every action of the month) that the inbox doesn't cover yet. Each inbox item links to its page. 2026-12-13.

| Screen | Item                                                                                    | Source                                       | v2     | Where in v2                                                                                                                           |
| ------ | --------------------------------------------------------------------------------------- | -------------------------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------- |
| S01    | Verdict: open items that need you now, fleet availability, as-of, excluded machines     | `adapter.ts` `verdictOf`                     | same   | top of the page                                                                                                                       |
| S01    | Action strips: high and medium nudges, Team Focus actions open                          | `sweep.ts` `dashboardStrips`                 | same   | under the verdict                                                                                                                     |
| S01    | Action Center banner (Page `before`)                                                    | `Page.tsx`                                   | same   | above the page body                                                                                                                   |
| S01    | Breakdown overview: 5 headline cards, lead card big, drills and changes vs 30 days      | `cards.ts` group `running`                   | same   | above the inbox (the wireframe's figure row)                                                                                          |
| S01    | What needs you now: tickets past a clock, paused, overdue tasks; 10 rows then paging    | `tables.ts` `needsOf`                        | moved  | inside "What needs you now", under the inbox, titled "Open tickets past their clock"; the region keeps its name and heading           |
| S01    | "Nothing needs you now" and "could not be loaded" lines                                 | `tables.ts` `needsOf`                        | moved  | same card, under the inbox                                                                                                            |
| S01    | Where the time goes (cards) and Machine data (cards, register links, drills)            | `cards.ts` groups `time`, `fleet`            | moved  | "All the numbers" (closed), same order; all 17 cards still on the page                                                                |
| S01    | Problems costing the most downtime: ranked bars, 30-day change, drill, Problem Analysis | `tables.ts` `costliestOf`                    | moved  | "All the numbers"                                                                                                                     |
| S01    | Failing faster than before: the machines, "and N more", Why                             | `tables.ts` `warningOf`                      | moved  | "All the numbers"                                                                                                                     |
| S01    | Bubble chart with type, cell and age filters; expansion timeline; their drills          | `adapter.ts` `chartsOf`                      | moved  | "All the numbers"                                                                                                                     |
| S01    | Machines by downtime table                                                              | `tables.ts` `machinesTable`                  | moved  | "All the numbers"                                                                                                                     |
| S01    | Source line; 30-second refresh keeping the last good figures                            | `View.tsx`, `Page.tsx`                       | same   | foot of the page; unchanged                                                                                                           |
| S01    | One action inbox ranked by stake, records to fix last, status filter                    | ADR 0069 decision 3, wireframe S01           | better | "What needs you now": nudges and Team Focus actions as `InboxItem`, `byStake`, `data-gap` last; Open, Acknowledged, Snoozed, Resolved |
| S02    | Open nudges (high, medium, low) with their machines and status                          | `action-center/adapter.ts` `rowOf`           | better | also items in Today's inbox (kind "Nudge"); each opens that nudge in the Action Center drawer                                         |
| S02    | Good-news nudges (`info`)                                                               | board `sev: info`                            | same   | Action Center only (not an action, so not in the inbox)                                                                               |
| S02    | Acknowledge, snooze, resolve, reopen; owner, due date, note; accept to a ticket         | `action-center/NudgeDetail.tsx`, `writes.ts` | same   | Action Center drawer; Today links to it                                                                                               |
| S02    | Status tabs (open, acknowledged, snoozed, resolved)                                     | `action-center/View.tsx`                     | better | Action Center, and the same four statuses as Today's inbox filter                                                                     |
| S02    | Priority and type filters, search, sort, priority cards, verdict                        | `action-center/Nudges.tsx`                   | same   | Action Center only                                                                                                                    |
| S02    | Machines needing attention (risk table)                                                 | `action-center/Risk.tsx`                     | same   | Action Center only                                                                                                                    |
| S17    | Needs an owner: open actions nobody owns, biggest first                                 | `team-focus/adapter.ts` `startOf`            | better | also items in Today's inbox (kind "No owner"), by hours a month; "I'll take it" stays on Team Focus, which each item opens            |
| S17    | Owned open actions, in-progress, done and skipped                                       | `team-focus/adapter.ts` `rowOf`              | better | also in Today's inbox: owned as "Decide", in progress as Acknowledged, done or skipped as Resolved; record gaps (lane E) last         |
| S17    | Every action of the month (table), status, owner and note saves                         | `team-focus/tables.tsx`, `detail.tsx`        | same   | Team Focus only                                                                                                                       |
| S17    | People load table, rebalance, cards, verdict, rows behind                               | `team-focus/View.tsx`                        | same   | Team Focus only (a Team load side card on Today is not in this PR: see the PR's "What must be decided")                               |
