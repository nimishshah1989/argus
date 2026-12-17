# 0180 — A PM job's report carries the plant's PM code

Date: 16 Dec 2026 · Thread "Fix demo showing fake breakdowns today". Found while fixing the demo (PR 1008): the phone's PM close (`apps/web/src/components/pmDraft.ts`) sends the tick list and no code, so the report's `maint_code` stayed NULL. Every figure tells planned work from a breakdown by `maintCode === 'PM'` (87 reads, `isPm` in `packages/domain/src/analytics/rows.ts` among them), so each PM visit closed in the app counted as a breakdown: downtime, breakdown-free days, nudges, MTBF. Nimish's standing goal is a bug-free production; the coordinator asked for the fix on 16 Dec 03:33Z.

## Decision

1. **The store fills the code, not the phone.** When a report is stored for a ticket raised through the `pm` channel and the close names no failure code, the report takes the plant's own PM code (resolved through its failure list, any case or alias) in `failure_component` and its `maint_code` mirror. Slice 49 R8 still holds: the phone sends no code and nobody is asked for one.
2. **A named code wins.** A close that names a code keeps it, as before.
3. **No PM on the list, no guess.** A plant whose failure list has no PM code keeps NULL; the database trigger would refuse an unknown code, and the list is the plant's.
4. **Only new closes.** PM reports already stored with NULL are not rewritten here. Correcting them is a data change on production: count first, back up, and only with Nimish's go.

## Why not read the channel in the figures

The figures read reports, and most of the 87 reads have no ticket beside them. One stored code keeps one truth, the same as imported history (Bhavin's log files PM visits under `PM`).
