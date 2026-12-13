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

## Issues-first rebuilds (ADR 0069): S03 Machines register and S10 Team (#886 ticket 7)

Full rows: `docs/design/v2/scope/machines-register.md` and `docs/design/v2/scope/manpower.md`, section "ADR 0069 issues-first page". Nothing is dropped; every v1 item moved into a layer.

| Screen | Item                                                                        | Source                             | v2     | Where in v2                                          |
| ------ | --------------------------------------------------------------------------- | ---------------------------------- | ------ | ---------------------------------------------------- |
| S03    | Count, load, age cards; controller, make, by-category tables; machine list  | engine `registers`                 | moved  | "All the numbers", closed, with the Excel download   |
| S03    | Verdict, register switch, "See the machines"                                | `registersModel`                   | same   | layer 1                                              |
| S03    | Fix first (most hours lost; old and losing hours), machines worst first     | `a8-age` scatter in the same reply | better | layers 2 and 3, only on registers the reply measured |
| S10    | Three figures, the engine's chart, six tables with their lines and toggle   | engine `a4-manpower`               | moved  | "All the numbers", closed                            |
| S10    | Verdict, "Show the rows behind Manpower"                                    | `manpowerModel`                    | same   | layer 1                                              |
| S10    | Fix first (slow repairs, few hands, hidden load), one chart with 4 switches | Manpower table, PM jobs, KPI cards | better | layers 2 and 3                                       |
