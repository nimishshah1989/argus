# 0090 — Spares: a pick list, a stock file in and a consumption file out

Date: 14 Dec 2026 · Proposed in the thread "Build spares with SAP bridge" (T2 of the 14 Dec build); takes effect when the PR that adds it merges.

## Context

- Bhavin named spares as "completely missing, on purpose" (14 Dec meeting, 23:51). Cosmos keeps its stock in SAP and nobody at the plant can reach SAP's interface. He asked for a bridge by Excel: the stock file goes in, a consumption file comes out for the stores person to post, the technician picks the spare from a list that shows what is in stock, and the ISO list of critical spares grows by use.
- Today a breakdown report holds one free-text field. The 14 Dec export has spare text on 292 rows in 217 spellings and no cost on any row, so nothing can be counted.
- Migration 0017 (ADR 0082) gave the module `spare` and `spare_issue`. Building on them showed five facts with nowhere to live.
- **Nobody has seen a SAP stock file from Cosmos.** Every column name in such a file is unknown here.

## Decision

1. **The column names of the stock file are the plant's, never ours.** The person who uploads says which column of their file is the code, the name, the stock, and optionally the unit, the minimum and the price. The choice is kept in the setting `spares.stockColumns` and offered again next time. Argus guesses a column only when its heading is exactly the Argus word. A file that lacks a chosen column is refused whole, naming the column and listing the headings the file does have.
2. **One upload is one `import_batch` (`spares:stock`) with its `import_row`s**, checked first and loaded only when a person presses Load, as company setup does (ADR 0135). A spare the file does not name keeps its last figure and its date.
3. **What is in stock now is worked out, never stored**: the figure of the last file, minus every line that is not voided and that the stores had not yet been sent before that figure was taken. A line stops counting only when it went out in a consumption file before the stock figure's date, because only then can SAP's figure already contain it. The uploader states when the file was taken from SAP; the rule on the screen is "post the last consumption file in SAP, then export stock".
4. **Stock cannot go below zero without a reason from a fixed list** (`spare_issue.override_reason`: the stock file is old, received but not posted, the count is wrong, borrowed). It is a list and not text because a note about a spare belongs in its thread (ADR 0082, point 9). A spare with no stock figure yet has nothing to guard and is issued freely.
5. **"Not in the list" is a spare that waits** (`spare.pending`). The technician types a name; the line is recorded against a pending spare, so the job is never held up. The storekeeper's queue shows each pending name with the closest spares of the master and either says "it is this one" (the lines move, the spelling becomes an alias, the pending row is switched off and remembers where it went in `merged_into_id`) or "it is new". The same queue takes the spellings of the old reports. **A person confirms every match; nothing is merged by score alone.**
6. **Old reports give names, not quantities.** `spares:collect` reads the spare text already stored on the plant's own breakdown reports and puts each distinct spelling in the queue. It writes no `spare_issue`: the old text has no quantity, and a made-up "1" would sit in the stores file as a fact.
7. **The consumption file** holds every line not yet sent, marks them sent in the same transaction, and can be downloaded again by its time. Two people pressing at once get one file of lines each, never the same line twice. A sent line cannot be voided in Argus: the stores person corrects it in SAP.
8. **Critical spares.** A spare becomes a candidate when it was used on three or more jobs in ninety days or a job waited for it. A supervisor answers yes or no (`critical_decided_at`, `critical_decided_by_person_id`); a "no" is remembered and not asked again. A spare is low when it has a minimum and its stock now is at or below it.
9. **Lines are written beside the close-out, not inside the close command.** `POST /tickets/:id/spares` adds a line and the close-out form calls it. The ticket commands, their idempotency and the ticket reply are untouched, so the locked phone flows change only by gaining the picker in place of typing.
10. **Money only when the file has a price.** A line copies the spare's price on the day. With no price the analysis shows counts and quantities and no rupees.

## Why five columns and not existing ones (D17's rule)

| Fact                          | Why it could not live elsewhere                                                                                                  |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `spare.pending`               | `active = false` already means "switched off"; a waiting name is in use on jobs                                                  |
| `spare.merged_into_id`        | Without it a merged spelling's history cannot be traced, and the alias alone does not say which row it was                       |
| `spare.critical_decided_*`    | `critical = false` cannot tell "never asked" from "asked and refused", so a refused candidate would return every day             |
| `spare_issue.override_reason` | The audit line could hold it, but "how often is the stock file wrong" is a figure, and figures are not read from the audit trail |

No new table. The budget of 51 stands.

## Rejected

- **Our own names for SAP's columns** (a fixed template). The plant would have to rework every export by hand, and we would be guessing a system we have not seen.
- **Matching spellings automatically above a score.** "Bearing 6204" and "Bearing 6205" are one character and two different parts.
- **Lines inside the close command.** It would change a locked, idempotent command and the offline queue for a list that can be written on its own.
- **Reducing a stored stock figure on every line.** Two figures (ours and the file's) drift; one figure and a sum cannot.
- **Loading old spare text as issues with quantity 1.**

## Consequences

- The module exists at `apps/server/src/modules/spares`. The imports module gains upload-batch functions that take the batch's source, used by company setup and by spares.
- The tickets module gains one read for other modules (`ticketFactsByIds`), so spares never names `ticket` in SQL.
- Roles: a technician, supervisor, head or admin adds a line; a supervisor, head or admin runs the stock file, the consumption file, the queue and the critical list. There is no stores role yet; until the access map (ADR 0130) gives one, the stores person signs in as a supervisor.

## Unverified

- The shape of the real SAP stock file: one row per spare is assumed. A file with one row per store or per batch of the same code is refused readably ("the code appears twice"), not summed.
- Whether the stores person can post a file into SAP as it is, or re-keys it. The file's columns are our plain ones until a sample of what SAP accepts is seen.
- The thresholds of point 8 (three jobs in ninety days) are a first guess, not measured on Cosmos data.
