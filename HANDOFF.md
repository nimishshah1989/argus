# HANDOFF

## Where this session stopped (24 Dec 2026, thread "Build part and fault codes")

- PR "Part and fault codes" (this branch, ADR 0330, seed plan/fault-codes-seed, migration 0140): rules reader `packages/domain/src/fault-codes/` (`readFault`, word lists in catalogue.ts, `~` = loose word, each code sure or a suggestion); a close report stores the sure codes as `code_source = 'read'` with `code_read_version`; `pnpm codes:read --tenant <slug> [--apply]` fills old reports (never a person's codes, never a cause). Server test: apps/server/test/fault-codes.test.ts.
- Accuracy on hand-labelled 2026 rows (Claude's labels, approximate): sure codes right 97% (where on the machine), 90% (part), 97% (what went wrong) on a fresh 110-row sample; filled on 66%, 55% and 30%. Part codes on old reports are estimates until Bhaven checks /mnt/project-files/fault-codes/part-and-fault-codes-for-bhaven.xlsx.
- A person's check keeps both halves: `code_suggested` (jsonb) holds what the app suggested (code, word, sure, version, the two texts) beside the person's codes, so corrections can be told from agreements (ADR 0330 point 8, Nimish 24 Dec: keep learning from human checks).
- Nothing reads the new codes yet; no screen changed. HOLD: do not merge until Nimish approves the close-out card (coordinator, 23 Dec 17:40Z).

## Next

- Learning from checks (ADR 0330 point 8): proposed word rules from repeated corrections, replayed on checked records, approved by a named plant person; accuracy per field over time.
- Close-out: show the suggestions for the technician to confirm or change in a tap, and pick the cause (wireframe or screenshots to Nimish first; the close screen is a locked phone flow).
- Analysis by place and part (old codes marked as estimates), then repeat breakdowns keyed on place + part (changes a live figure: show Nimish first).
- `pnpm codes:read` on the demo; on Cosmos only with Nimish's own yes.
- Plant-editable code lists (list_item) once Bhaven's sheet is back.
