# Handoff — T2, spares and the stock file bridge (14 Dec 2026)

**Thread:** "Build spares with SAP bridge" · **Branch:** claude/project-thread-9cxyx2 · **ADR:** 0090 · **Migration:** 0025

## Done (server)

- Migration `0025_spares_bridge.sql` and its revert: `spare.pending`, `spare.merged_into_id`, `spare.critical_decided_at`, `spare.critical_decided_by_person_id`, `spare_issue.override_reason`. No table.
- Module `apps/server/src/modules/spares`: routes under `/api/v1/spares`, `/api/v1/tickets/:id/spares` and `/api/v1/spare-lines/:id/void`. Contracts in `packages/shared/src/spares.ts`; pure rules in `packages/domain/src/spares`; who may do what in `packages/domain/src/permissions/views.ts`.
- Stock file: `POST /spares/stock/upload` keeps the file as an `import_batch` (`spares:stock`) and returns its headings; `…/batches/:id/check` and `…/load` take the chosen columns. The choice is kept in the setting `spares.stockColumns`.
- Stock now = the file's figure minus the lines not voided and not sent to the stores before the figure's date. The sum is the `USED` fragment in `repo.ts`, the only place the rule is written.
- Consumption file: `POST /spares/consumption/file` marks the waiting lines sent and answers the new file's time and name (409 when nothing is new); `GET /spares/consumption/file?sentAt=` gives a file's bytes, the first time and every time after.
- Queue: `GET /spares/queue`, `POST /spares/:id/merge`, `POST /spares/:id/accept`, `POST /spares/queue/collect`; command `pnpm spares:collect --tenant <slug> [--apply]` (infra/STAGING.md, last section).
- Critical list: `GET /spares/critical`, `POST /spares/:id/critical`. Analysis: `GET /spares/analysis?from&to`.
- Imports gained `repo/uploads.ts` (upload batches by source); tickets gained `ticketFactsByIds`.
- Proof: `apps/server/test/spares.test.ts` (12 tests, the done-check is the first test of the second block), `packages/domain/src/spares/spares.test.ts`.

## For other threads

- A price is money: `unitCost` and every `cost` are null for a login `canMoney` refuses.
- Company setup can add a spare-master template step by calling `createSpare` / `patchSpare` in `spares/master.ts` (natural key: the code, compared without case). They are not exported from the module's `index.ts` yet; export them when the step is built.
- The pause reason that counts as "waiting for a spare" is any wait reason whose code matches `spare|part|material|store` (`packages/domain/src/spares/waits.ts`), the same words the wait insight uses.

## Not done

- Screens: the Spares page (Stock, Used, Critical list, SAP files) and the picker in the close-out form.
- A stores role. Until the access map gives one, the stores person signs in as a supervisor.

## Unverified

- No real SAP stock file has been seen. One row per spare is assumed; two rows with one code are refused, not summed.
- The consumption file's columns are plain ones of ours; what SAP accepts on upload is unknown.
- The critical thresholds (three jobs in ninety days) are a first guess.
- Not run against staging. Nothing was written to staging by this thread.

## Review round (14 Dec, late)

The automated review of the server PR raised 43 points; 39 are fixed in the second commit, each with a test where a test can show it. What changed in behaviour:

- A stock file with one code on two rows is refused whole at load (the preview marks both rows). A file dated earlier than the last loaded one is refused.
- A comma in a number is only a thousands mark; "12,5" is refused, not read as 125.
- Matching keeps Gujarati and Hindi vowel signs, and reads "35 x 52 x 7" as "35x52x7".
- Days are the plant's days (analysis period, "Used on" in the consumption file).
- One writer of spare identity at a time per plant (advisory lock), so two requests cannot both create the same code or name.
- A wait counts towards the critical question only when the job used exactly one spare.

Not changed, with reasons on the PR: a file downloaded again reads codes and names from today's list (lines and quantities are frozen); the ADR's wording on two presses and on who reads the critical list is corrected in the next seed; `critical_decided_by_person_id` may stay null because a login need not be a person.
