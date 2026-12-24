# HANDOFF

## Where this session stopped (24 Dec 2026 08:00Z, thread "Build part and fault codes")

- PR "Part and fault codes" (this branch, ADR 0330, seed plan/fault-codes-seed, migration 0140): rules reader `packages/domain/src/fault-codes/` (`readFault`, word lists in catalogue.ts, `~` = loose word, each code sure or a suggestion); a close report stores the sure codes as `code_source = 'read'` with `code_read_version`; `pnpm codes:read --tenant <slug> [--apply]` fills old reports (never a person's codes, never a cause). Server test: apps/server/test/fault-codes.test.ts.
- Accuracy on hand-labelled 2026 rows (Claude's labels, approximate): sure codes right 97% (where on the machine), 90% (part), 97% (what went wrong) on a fresh 110-row sample; filled on 66%, 55% and 30%. Part codes on old reports are estimates until Bhaven checks /mnt/project-files/fault-codes/part-and-fault-codes-for-bhaven.xlsx.
- A person's check keeps both halves: `code_suggested` (jsonb) holds what the app suggested (code, word, sure, version, the two texts) beside the person's codes, so corrections can be told from agreements (ADR 0330 point 8, Nimish 24 Dec: keep learning from human checks).
- Close-out card (screens/v2/ticket/close/FaultCodes.tsx): suggestions from the words, colour per code (kit status group `codes`), "Looks right", cause picked by the person.
- Learning (ADR 0331, migration 0141 `fault_code_rule`): `packages/domain/src/fault-codes/learn.ts` (drafts: 3+ corrections from 2+ people, 80% agree, agreement counts half; replay fixes/breaks; accuracy by month); routes GET/POST /api/v1/fault-codes/rules, GET /api/v1/fault-codes/learning (tickets/fault-learning-routes.ts); page Settings > Part and fault learning (screens/v2/fault-learning). Tested end to end on a local demo.
- PR 1201 merged 24 Dec 07:05Z after Nimish approved the screens; live on Cosmos and the demo (42b93cf).
- Tester's run (24 Dec): one change checked all four fields. Fixed on this branch (ADR 0332, seed plan/fault-codes-checked-seed): `codes.checked` lists the fields a person looked at, stored in `code_suggested.checked`; learning and accuracy skip the others. "chiller" stays Other (Cosmos chillers are spindle-oil chillers, plant code CHI); "near X" left alone (would break "air leak near the ATC").

## Next

- Load Bhaven's marked sheet as the first checks once it is back.
- Analysis by place and part (old codes marked as estimates), then repeat breakdowns keyed on place + part (changes a live figure: show Nimish first).
- `pnpm codes:read` on the demo; on Cosmos only with Nimish's own yes.
- Plant-editable code lists (list_item) once Bhaven's sheet is back.
