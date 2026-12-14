# 0082 — One data model for spares, PM workflow, planner, conversation and dashboards

Date: 14 Dec 2026 · Proposed in the thread "Lay the data model foundation"; takes effect when the PR that adds it merges (Nimish allowed merging green PRs on 13 Dec, and on 14 Dec asked for the whole plan to be built now).

## Context

- On 14 Dec Nimish asked for all of the deep plan (spares, the PM workflow, the manpower planner, voice and glossary, conversation, dashboards) to be built at once by parallel threads. If each thread wrote its own migration, they would collide on file numbers, on shared tables (`person`, `file`) and on each other's names.
- D17 (13 Nov) caps the product at 40 tables and allows a new one only when the data cannot live in an existing table. `packages/db/test/isolation.test.ts` enforces the list. The brief for this work named about twenty new tables. D17's rule is sound; its number was set before these modules existed.
- What already exists was checked first, in the migrations and in `docs/slices/49-pm-plans.md`:
  - `pm_plan` already holds the frequency per machine (`machine_id` + `interval_days`) and, as a category-level row, the checklist of a machine type. The result of a PM, with its readings, is already `breakdown_report.pm_report`. A PM job is a ticket on the `pm` channel.
  - `glossary_term` already is "an alias, its agreed spelling, and a language" (`source`, `english`, `direction`).
  - `list_item.aliases` is the precedent for other spellings as a column.
  - `import_batch` and `import_row` already record an uploaded file row by row.
- Bhavin's Manpower Planner v0.9.0 (dummy data) was read for the planner's shape: 219 positions, 363 people, three shifts that overlap by 30 minutes, one standing board, named snapshots, and per-person survey answers (type, maximum hours, Sunday, machine group, two machines).

## Decision

1. **One migration, `0017_work_foundation.sql`, adds eleven tables.** D17's budget becomes 51. D17's rule does not change: a table only when the data cannot live in an existing one, argued in an ADR.

   | Module       | Tables                                   | Why not an existing table                                                                               |
   | ------------ | ---------------------------------------- | ------------------------------------------------------------------------------------------------------- |
   | Spares       | `spare`, `spare_issue`                   | A spare has stock, a unit, a SAP code and its own page; an issue is many rows per job with a quantity   |
   | PM workflow  | `pm_occurrence`, `pm_assignment`         | A planned date with a state exists before any ticket; people are planned on it before any crew exists   |
   | Planner      | `position`, `placement`, `plan_snapshot` | A staffing board of production posts; `roster_entry` is the dated on-call ladder of maintenance         |
   | Conversation | `thread`, `message`, `thread_member`     | Messages need their own volume, retention and read state; `ticket_event` stays the ticket's audit trail |
   | Dashboards   | `dashboard`                              | A layout per person needs a link to the person, which a `setting` key cannot carry                      |

2. **Eleven things asked for as tables are not tables.**

   | Asked for                         | Lives in                                                                                                  |
   | --------------------------------- | --------------------------------------------------------------------------------------------------------- |
   | `spare_alias`                     | `spare.aliases`, a text list with an index, as `list_item.aliases`                                        |
   | `spare_stock`                     | `spare.stock_qty`, `stock_as_of`, `stock_batch_id`; each upload is an `import_batch` with its rows        |
   | `pm_checklist_template`, items    | The category-level `pm_plan`; a machine plan with an empty checklist takes its category's (a domain rule) |
   | `pm_checklist_result`             | `breakdown_report.pm_report` (`readings` holds the numbers), as today                                     |
   | Production shifts as `shift` rows | The `roster_shifts` setting                                                                               |
   | A person-attributes table         | Eight nullable columns on `person`                                                                        |
   | `attachment`                      | `file.message_id`                                                                                         |
   | Read marker                       | `thread_member.last_read_seq`                                                                             |
   | Room or group table               | `thread.kind = 'room'` with a title; its members are `thread_member` rows                                 |
   | `board_item`                      | `dashboard.items`, a list on the row, 24 at most                                                          |
   | Glossary alias and language       | Already `glossary_term`; only Hindi (`hi`, `hi-Latn`) is added to `direction`                             |

3. **The production shifts are a setting because they overlap.** Every breakdown is filed under the one `shift` row its time falls in. Three overlapping rows in `shift` would file a 15:10 breakdown under two shifts and change every shift figure. `placement.shift_code` and `person.fixed_shift` therefore hold a code, checked by pattern, and not a foreign key.

4. **The cards table is `dashboard`, not `board`.** "Board" already means the TV live board, a sign-in role and `packages/shared/src/board.ts`.

5. **"Ticket or PM" is one link.** A PM job is a ticket, so `spare_issue.ticket_id` covers both. `pm_occurrence.ticket_id` ties a planned date to its job, one ticket to one occurrence.

6. **States with facts.** `pm_occurrence.state` is `proposed`, `notified`, `confirmed`, `locked`, `done`, `missed` or `cancelled`. The database refuses `confirmed` or `locked` without a confirmation time, `locked` without a lock time, and `done` without a done date. Which state may follow which is the PM module's rule, tested there. `cancelled` was added to the six states of the brief so that a withdrawn date keeps its row.

7. **History is switched off, never deleted.** The app role has no `DELETE` on `spare`, `spare_issue`, `pm_occurrence`, `position`, `thread` and `message` (`active`, `voided_at`, `cancelled`, `archived_at`, `deleted_at`). It may delete a `pm_assignment`, a `placement`, a `plan_snapshot`, a `thread_member` and a `dashboard`.

8. **Tenancy as everywhere.** Each table has `tenant_id`, forced row security, `tenant_isolation`, and 0016's `backup_read` with its grant. Every link between two tenant tables is a composite foreign key on `(tenant_id, id)`, so a row cannot point into another plant.

9. **Erased stays erased.** A trigger on `person` (the pattern of 0014) clears the eight planner columns and replaces the person's name, short name, number and usernames in every message body and room title of the plant. Free-text note columns were left out of the new tables on purpose: a note about a planned PM or a spare belongs in its thread, where erasure reaches it.

10. **Shared words.** `packages/shared/src/work-model.ts` lists every CHECK value and the shapes of the planner and dashboard JSON columns (`position.required`, `plan_snapshot.placements`, `dashboard.items`, the `roster_shifts` setting). `message.payload` and `plan_snapshot.summary` are left open until the threads that write them fix their shape. `tools/work-model-contract.test.ts` reads the migration and fails when a CHECK list or a limit differs from the shared one; the JSON shapes are held by the schemas in code, not by the database.

11. **Ownership is fixed now.** `apps/server/src/modules/manifest.ts` names five new modules and their tables (`spares`, `pm`, `roster`, `conversation`, `dashboards`) before their folders exist, so no two threads edit the same lines. `docs/loop/RESERVED.md` gives each thread its own migration and ADR numbers.

## Rejected

- **One migration per thread.** Nine files touching `person`, `file` and each other's tables in an unknown merge order. A fresh install runs files in number order, staging runs them in merge order, and the two would differ.
- **The twenty tables as briefed.** About half of them store what an existing table or column already holds, which is the duplication D17 was written to stop.
- **A PM job raised as a ticket the day it is confirmed, with the crew as the assignment.** An open ticket two weeks ahead shows on the Desk, and people in `crew_member` count as engaged in the work-flow figures.
- **A generic `assignment` or a `work_object` table with a type and an id.** A link without a foreign key cannot be kept inside one plant by the database.
- **A dated roster row per person per day for production.** The planner keeps one standing board and named snapshots. 363 people on a dated grid is 130,000 rows a year that nobody asked for.
- **End-to-end encrypted messages.** Search, erasure, audit and export need the server to read a message.

## Consequences

- The build threads start from tables on `main`. A thread that still needs a migration takes a number from its block and says in its ADR why the data could not live in an existing table.
- Reverts run newest first: `0017` must be reverted before `0015` (its `pm_occurrence` points at `pm_plan`) and before `0013` (its trigger watches `person.erasure_hash`). The two existing tests that revert those files now revert `0017` first.
- An import that is undone (`import_undo`) stops with a foreign-key error if one of its tickets already has a spare issue, a thread or a planned PM. That is the safe failure; the imports module decides whether to offer more.
- Left to the modules, on purpose: the allowed order of PM states, "a machine plan with an empty checklist takes its category's", the alias matching and "no alias on two spares", the file types a conversation accepts, the retention period of messages, the widget catalogue, and widening the glossary direction in `plant-settings.ts` to the two Hindi values.
- `docs/DATA-MAP.md` gains the eleven tables with their personal data. Messages are personal data.

## Unverified

- The SAP stock file has not been seen. `spare` assumes one stock figure per spare and no storage locations. If the file has several stores per spare, the spares thread adds a migration from its block.
- The planner model was read from dummy data and screen captures of v0.9.0, not from Bhavin.
- Not load-tested. The message indexes are the ones a thread view, an unread count and a retention purge need; nothing was measured.
