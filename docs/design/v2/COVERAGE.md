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
