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

## Issues-first rebuilds (ADR 0071)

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
| S12    | Tables Entries not placed, Words not recognised, the keyword list        | answer key tables 4–6                       | moved | S16 "Problem groups to tidy" (ADR 0071 decision 7); a note on S12 links there                |
| S12    | The rows behind the figure                                               | ADR 0036 rows-behind                        | same  | the "Breakdowns studied" tile, inside "All the numbers"                                      |
| S16    | Every approved S16 section                                               | `design/wireframes/S16-data-checklist.html` | same  | unchanged                                                                                    |
| S16    | S12's three cleaning tables (same columns, rows, read-only keyword note) | S12 answer key tables 4–6                   | moved | "Problem groups to tidy", after "Records to fix"; absent when `a10-problems` is not computed |
