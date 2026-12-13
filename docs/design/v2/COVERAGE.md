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

## Breakdown explorer: S07, S08, S09 and S20 on one page (ADR 0072 decision 4, #886 ticket 5)

MTTR and MTBF (S09), BD % and PM split (S07), Category and cell (S08) and Shift-calendar KPIs (S20) fold into one
Breakdown explorer, drawn as approved wireframe S09. The four old routes draw it in place, each under its old title and
opened on its own preset. Everything the four pages had sits in All the numbers, closed. Nothing is dropped. Full rows:
`docs/design/v2/scope/{mttr-mtbf,bd-pm,category-cell,shift-kpis}.md`.

| Item                                                                     | Source                      | v2      | Where in v2                                                                                                                                      |
| ------------------------------------------------------------------------ | --------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| S09: plant MTTR and MTBF answer                                          | a3 plant row                | same    | verdict headline                                                                                                                                 |
| S09: slowest cell line                                                   | a3 By Cell                  | moved   | All the numbers › MTTR and MTBF answer lines; Fix-first card when ≥ 2× plant                                                                     |
| S09: 7 charts                                                            | `ch-a3-*`                   | moved   | All the numbers › MTTR and MTBF › Charts; by category, cell and age band are also the switched chart                                             |
| S09: By Category, By Cell, By Age Band, By Individual Machine (125)      | a3 tables                   | moved   | one closed fold each (search, sort, paging, chips); also the chart's rankings                                                                    |
| S09: month-on-month MTTR / MTBF by cell and age band (4 tables)          | a3 paired tables            | moved   | All the numbers (all 4, with notes); the chart's "By month" heat grid                                                                            |
| S09: See the rows                                                        | `seeRowsFor`                | same    | page action under the verdict                                                                                                                    |
| S07: answer (BD, PM, availability, worst cell)                           | `bdPmModel` verdict         | moved   | All the numbers › BD % and PM split answer lines                                                                                                 |
| S07: 6 figures with yardsticks                                           | a1 KPIs                     | moved   | All the numbers › BD % and PM split tiles                                                                                                        |
| S07: 2 charts                                                            | a1 charts                   | moved   | All the numbers › BD % and PM split › Charts                                                                                                     |
| S07: By Cell — Detail, BD % / PM % month tables, BD and PM hours by cell | a1 tables                   | moved   | one closed fold each with its line; BD %, PM %, BD hours by cell are also chart ranking and grid                                                 |
| S07: table lines                                                         | `takeawaysOf`               | changed | same line, always neutral (rule 8a)                                                                                                              |
| S08: answer lines                                                        | `categoryCellModel` verdict | moved   | All the numbers › Category and cell answer lines                                                                                                 |
| S08: 8 charts                                                            | a2 charts                   | moved   | All the numbers › Category and cell › Charts; hours and breakdowns by category and cell are also the chart                                       |
| S08: By Category / By Cell — Detail, Machine-Level Detail                | a2 tables                   | moved   | one closed fold each                                                                                                                             |
| S20: compare, shift split, backlog, breakdown map sections               | four shift figures          | moved   | All the numbers, drawn by `SectionView`; shift split is also the chart (group Shift), map heat grids by machine and shift are the by-month grids |
| S20: page verdict (working-hour basis)                                   | `shiftKpisModel` verdict    | moved   | line above the shift sections in All the numbers                                                                                                 |
| S20: half-the-hours line                                                 | `mapTakeaway`               | changed | the same line, neutral with the tag Note in the adapter and in the explorer (UX-RULES 60 as amended): no breach, so no warning                   |
| Not computed, loading, error, offline, refused                           | `ModelFrame`                | same    | unchanged states under each route's title                                                                                                        |

## Issues-first Today: one action inbox (ADR 0072 decisions 1, 3 and 6; #886 ticket 4)

S01 (Today, `screens/v2/dashboard`) gets the one action inbox, with the "Down right now" and "Team load" side cards. S02 (Action Center) and S17 (Team Focus) keep their pages and routes in this PR: they hold the writes (acknowledge, snooze, resolve, reopen, accept to a ticket; assign, status, owner, note) and tables (risk, people load, every action of the month) that the inbox doesn't cover yet. Each inbox item links to its page. 2026-12-13.

| Screen | Item                                                                                                     | Source                                                                   | v2      | Where in v2                                                                                                                                                                                                       |
| ------ | -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S01    | Verdict: things that need you now (the inbox's open items), fleet availability, as-of, excluded machines | `adapter.ts` `verdictOf`                                                 | changed | top of the page; it counts the inbox's open items in the wireframe's words ("5 things need you."), not the desk's tickets past their clock (ADR 0072 decision 3), which stay counted and listed in the inbox card |
| S01    | Action strips: high and medium nudges, Team Focus actions open                                           | `sweep.ts` `dashboardStrips`                                             | same    | under the verdict                                                                                                                                                                                                 |
| S01    | Action Center banner (Page `before`)                                                                     | `Page.tsx`                                                               | same    | above the page body                                                                                                                                                                                               |
| S01    | Breakdown overview: 5 headline cards, lead card big, drills and changes vs 30 days                       | `cards.ts` group `running`                                               | same    | above the inbox (the wireframe's figure row)                                                                                                                                                                      |
| S01    | What needs you now: tickets past a clock, paused, overdue tasks; 10 rows then paging                     | `tables.ts` `needsOf`                                                    | moved   | inside "What needs you now", under the inbox, titled "Open tickets past their clock"; the region keeps its name and heading                                                                                       |
| S01    | "Nothing needs you now" and "could not be loaded" lines                                                  | `tables.ts` `needsOf`                                                    | moved   | same card, under the inbox                                                                                                                                                                                        |
| S01    | Where the time goes (cards) and Machine data (cards, register links, drills)                             | `cards.ts` groups `time`, `fleet`                                        | moved   | moved again (ADR 0078): see "Today's fold moves to its questions"                                                                                                                                                 |
| S01    | Problems costing the most downtime: ranked bars, 30-day change, drill, Problem Analysis                  | `tables.ts` `costliestOf`                                                | moved   | moved again (ADR 0078): S12                                                                                                                                                                                       |
| S01    | Failing faster than before: the machines, "and N more", Why                                              | `tables.ts` `warningOf`                                                  | moved   | moved again (ADR 0078): S03                                                                                                                                                                                       |
| S01    | Bubble chart with type, cell and age filters; expansion timeline; their drills                           | `adapter.ts` `chartsOf`                                                  | moved   | moved again (ADR 0078): S03                                                                                                                                                                                       |
| S01    | Machines by downtime table                                                                               | `tables.ts` `machinesTable`                                              | moved   | moved again (ADR 0078): S03                                                                                                                                                                                       |
| S01    | Source line; 30-second refresh keeping the last good figures                                             | `View.tsx`, `Page.tsx`                                                   | same    | foot of the page; unchanged                                                                                                                                                                                       |
| S01    | One action inbox ranked by stake, records to fix last, status filter                                     | ADR 0072 decision 3, wireframe S01                                       | better  | "What needs you now": nudges and Team Focus actions as `InboxItem`, `byStake`, `data-gap` last; Open, Acknowledged, Snoozed, Resolved                                                                             |
| S02    | Open nudges (high, medium, low) with their machines and status                                           | `action-center/adapter.ts` `rowOf`                                       | better  | also items in Today's inbox (kind "Nudge"); each opens that nudge in the Action Center drawer                                                                                                                     |
| S02    | Good-news nudges (`info`)                                                                                | board `sev: info`                                                        | same    | Action Center only (not an action, so not in the inbox)                                                                                                                                                           |
| S02    | Acknowledge, snooze, resolve, reopen; owner, due date, note; accept to a ticket                          | `action-center/NudgeDetail.tsx`, `writes.ts`                             | same    | Action Center drawer; Today links to it                                                                                                                                                                           |
| S02    | Status tabs (open, acknowledged, snoozed, resolved)                                                      | `action-center/View.tsx`                                                 | better  | Action Center, and the same four statuses as Today's inbox filter                                                                                                                                                 |
| S02    | Priority and type filters, search, sort, priority cards, verdict                                         | `action-center/Nudges.tsx`                                               | same    | Action Center only                                                                                                                                                                                                |
| S02    | Machines needing attention (risk table)                                                                  | `action-center/Risk.tsx`                                                 | same    | Action Center only                                                                                                                                                                                                |
| S17    | Needs an owner: open actions nobody owns, biggest first                                                  | `team-focus/adapter.ts` `startOf`                                        | better  | also items in Today's inbox (kind "No owner"), by hours a month; "I'll take it" stays on Team Focus, which each item opens                                                                                        |
| S17    | Owned open actions, in-progress, done and skipped                                                        | `team-focus/adapter.ts` `rowOf`                                          | better  | also in Today's inbox: owned as "Decide", in progress as Acknowledged, done or skipped as Resolved; record gaps (lane E) last                                                                                     |
| S17    | Every action of the month (table), status, owner and note saves                                          | `team-focus/tables.tsx`, `detail.tsx`                                    | same    | Team Focus only                                                                                                                                                                                                   |
| S17    | People load table, rebalance, cards, verdict, rows behind                                                | `team-focus/View.tsx`                                                    | same    | Team Focus; also the "Team load" side card on Today (ADR 0072 decision 3): each owner's open actions and hours, the open actions nobody owns, the people takeaway, and the way to Team Focus                      |
| S01    | Down right now: machines stopped on an open breakdown, longest down first, with cell and hours down      | desk open tickets (`GET /state`), `components/liveDowntime.ts` `downNow` | better  | "Down right now" side card beside the inbox (wireframe S01); each machine opens its ticket on the desk                                                                                                            |

## Issues-first rebuilds (ADR 0072)

Each page is verdict, Fix first, one chart with switches, then "All the numbers" (closed) holding everything the old page
had. Full rows: `docs/design/v2/scope/<screen>.md`.

| Screen | Item                                                                     | Source                                      | v2    | Where in v2                                                                                  |
| ------ | ------------------------------------------------------------------------ | ------------------------------------------- | ----- | -------------------------------------------------------------------------------------------- |
| S12    | Verdict (top problem group, share of hours) and its context line         | answer key `a10-problems`                   | same  | layer 1                                                                                      |
| S12    | Four page figures, four what-if figures                                  | answer key `a10-problems` KPIs              | moved | tiles and the what-if fold inside "All the numbers"                                          |
| S12    | Chart "Which problems cost the most?" with its numbers                   | answer key chart 1                          | moved | layer 3, switch "Hours" (default); the Fix-first groups' bars lit                            |
| S12    | Chart "Often, or long?" with its numbers                                 | answer key chart 2                          | moved | layer 3, switch "Often or long"; also inside "All the numbers"                               |
| S12    | Download Excel, 6 sheets                                                 | ADR 0036 R6                                 | moved | inside "All the numbers", same sheets                                                        |
| S12    | Tables All problem groups, Families of problems, Repeat offenders        | answer key tables 1–3                       | moved | inside "All the numbers", searchable, sortable, chips kept                                   |
| S12    | Tables Entries not placed, Words not recognised, the keyword list        | answer key tables 4–6                       | moved | S16 "Problem groups to tidy" (ADR 0072 decision 7); a note on S12 links there                |
| S12    | The rows behind the figure                                               | ADR 0036 rows-behind                        | same  | the "Breakdowns studied" tile, inside "All the numbers"                                      |
| S16    | Every approved S16 section                                               | `design/wireframes/S16-data-checklist.html` | same  | unchanged                                                                                    |
| S16    | S12's three cleaning tables (same columns, rows, read-only keyword note) | S12 answer key tables 4–6                   | moved | "Problem groups to tidy", after "Records to fix"; absent when `a10-problems` is not computed |

## Issues-first pages (ADR 0072)

A page rebuilt issues-first (verdict → Fix first → one chart or ranked list → "All the numbers", closed) keeps every
item of its old page. Full rows: `docs/design/v2/scope/<screen>.md`, section "ADR 0072 issues-first page" (ADR 0072 is
renumbered ADR 0072 on main).

| Screen | Item                                                                    | Source                              | v2     | Where in v2                                                              |
| ------ | ----------------------------------------------------------------------- | ----------------------------------- | ------ | ------------------------------------------------------------------------ |
| S10    | v1's answer: who handled the most breakdowns, who put in the most hours | `manpowerModel` verdict             | moved  | layer 1, under Why; the headline takes the S10 wireframe's breach counts |
| S10    | "Show the rows behind Manpower"                                         | `drillFor(a4-manpower)`             | same   | layer 1                                                                  |
| S10    | Three figures with yardsticks                                           | engine KPIs                         | moved  | All the numbers                                                          |
| S10    | Chart of breakdowns done by each person, with Show the numbers          | `ch-a4-count`                       | moved  | All the numbers; the same bars are the switch chart's first measure      |
| S10    | Manpower table (type chips, person chips, sort, search) and its line    | engine table 1                      | moved  | All the numbers                                                          |
| S10    | PM jobs and PM hours tables and their lines                             | engine table 2                      | moved  | All the numbers                                                          |
| S10    | Specialization with the category / fault-code toggle                    | engine table 3                      | moved  | All the numbers                                                          |
| S10    | Month-on-month breakdowns and hours handled                             | engine tables 4 and 5               | moved  | All the numbers                                                          |
| S10    | Fix first: slow repairs, too few hands, hidden load                     | Manpower table, KPI cards           | better | layer 2                                                                  |
| S10    | Chart with switches: done, supporting, repair time, PM jobs             | Manpower table, PM jobs             | better | layer 3                                                                  |
| S03    | Register switch `?register=`, verdict, "See the machines"               | `registersModel`                    | same   | layer 1; the verdict adds the breach count                               |
| S03    | Count, load and age cards with yardsticks                               | engine KPIs                         | moved  | All the numbers                                                          |
| S03    | Controller, Make and By Category tables and their lines                 | engine KPIs and table               | moved  | All the numbers                                                          |
| S03    | Machines on this register (every column, chips, search, sort)           | engine list                         | moved  | All the numbers                                                          |
| S03    | Download Excel (DOC. NO.)                                               | `registerSheets`                    | moved  | All the numbers, above the first table                                   |
| S03    | Fix first: most hours lost; old and losing hours                        | `a8-age` scatter and the list's Age | better | layer 2, measured registers only                                         |
| S03    | Machines, worst first: five rows, "Show all" for the rest               | `a8-age` scatter and the list       | better | layer 3, measured registers only                                         |

## Insights on the question pages (ADR 0077)

New items, not v1's: each of the thirteen insights of `GET /analytics/insights` (ADR 0070) and where it shows. Each is a
finding, one sentence and its rows in a closed "Show the numbers", in the card "What the records also show" after the
chart and before "All the numbers"; a thin or quiet insight is one grey line. Nothing on any page moves or goes.

| Screen | Item                                                                                              | Source                         | v2     | Where in v2                                            |
| ------ | ------------------------------------------------------------------------------------------------- | ------------------------------ | ------ | ------------------------------------------------------ |
| S01    | The server's inbox items (bounce-back, waits, one technician, warranty claim, PM drift, data gap) | insights reply `inbox`         | better | "What needs you now", ranked with the page's own items |
| S09    | 1 Where the downtime went (waiting against working)                                               | insights reply `downtimeSplit` | better | explorer, all four routes, insights card               |
| S09    | 2 Waits for spares and vendors                                                                    | `waits`                        | better | explorer insights card                                 |
| S09    | 3 Fixes that held (first-time fix, bounces)                                                       | `firstFix`                     | better | explorer insights card                                 |
| S09    | 4 Response time by hour, weekday and shift                                                        | `responseHours`                | better | explorer insights card                                 |
| S09    | 8 Which parts fail (failure modes)                                                                | `failureModes`                 | better | explorer insights card                                 |
| S09    | 12 What a shift handover costs                                                                    | `handover`                     | better | explorer insights card                                 |
| S03    | 5 How each machine fails (reliability advice)                                                     | `reliabilityAdvice`            | better | register insights card, after the worst-first list     |
| S03    | 10 Did the change work                                                                            | `changes`                      | better | register insights card                                 |
| S03    | 11 Warranty and AMC claims left (rupees for money roles)                                          | `coverClaims`                  | better | register insights card                                 |
| S03    | 9 PM readings drifting                                                                            | `pmDrift`                      | better | register insights card                                 |
| S10    | 6 Who knows each machine (coverage only, no ranking)                                              | `coverage`                     | better | Team insights card                                     |
| S10    | 7 Did the PM work                                                                                 | `pmEffect`                     | better | Team insights card                                     |
| S16    | 13 Fields the insights need (data health)                                                         | `dataHealth`                   | better | Data checklist, under the key figures                  |

## Today's fold moves to its questions (ADR 0078)

Every analytic lives under one question. Today (S01) keeps the verdict, the action strips, the five "Breakdown overview"
cards, the inbox, "Down right now" and "Team load" (wireframe S01). Everything that sat in Today's closed "All the
numbers" moves to the question page it answers, inside that page's own "All the numbers", built by the same code from
the same engine figures (`dashboard/moved.ts`, drawn by `dashboard/Parts.tsx`), and leaves Today. 2026-12-13.

| Screen    | Item                                                                                                                           | Source                      | v2    | Where in v2                                                                                                                                                        |
| --------- | ------------------------------------------------------------------------------------------------------------------------------ | --------------------------- | ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| S01 → S09 | Where the time goes: PM hours, BD hours with no downtime, plant events, average complaints a day, BD hours a day and a machine | `cards.ts` group `time`     | moved | Breakdown explorer (all four routes), "All the numbers", last section "Where the time goes"; same six cards, what each covers, change vs 30 days, rows behind each |
| S01 → S03 | Machine data: total machines, CNC, conventional, process, utilities, DG sets                                                   | `cards.ts` group `fleet`    | moved | Machines register, "All the numbers" of every register, section "Machine data"; same six cards with the change vs 30 days, rows behind, and "Open register" links  |
| S01 → S12 | Problems costing the most downtime: ranked bars, hours, share, breakdowns, the engine's total and its 30-day change, the drill | `tables.ts` `costliestOf`   | moved | Problem Analysis, "All the numbers", after the figures; the link "View Problem Analysis" is left out on the page it would open                                     |
| S01 → S03 | Failing faster than before: the machines (trend test), "and N more", Why                                                       | `tables.ts` `warningOf`     | moved | Machines register, "All the numbers", after Machine data                                                                                                           |
| S01 → S03 | Bubble chart (type, cell and age filters, zoom, drill) and the machine expansion timeline (numbers, drill)                     | `adapter.ts` `chartsOf`     | moved | Machines register, "All the numbers", after Failing faster                                                                                                         |
| S01 → S03 | Machines by downtime: machine, model, age, BD hours, breakdowns, MTTR; chips open the drawer                                   | `tables.ts` `machinesTable` | moved | Machines register, "All the numbers", after the two pictures                                                                                                       |
| S01       | "All the numbers" fold on Today                                                                                                | `View.tsx` `Body`           | moved | gone from Today: each of its items is on its question page above                                                                                                   |
| S01       | Verdict, action strips, Breakdown overview cards, inbox, Down right now, Team load, source line, 30-second refresh             | `View.tsx`, `Page.tsx`      | same  | unchanged                                                                                                                                                          |
