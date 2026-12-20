# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-20 · **By:** project thread "Fix everything in Bhaven's review notes" · **Branch:** claude/project-thread-n6xplc

## Bhaven's review (rows outside the Desk) — this PR: batch 5c, Add machine (row 36)

- Machine contract (`packages/shared/src/plant-settings.ts`) gains nameplate fields on create/patch/reply (reply: optional): controller, controllerModel, controllerSerial, purchasedOn, powerKw, capacityKva, assetCode. Create also takes lengthMm/widthMm/conveyor/efficiency → `metadata` (`MACHINE_METADATA_KEYS`), via the resource's `derive` on create only (an edit never rewrites metadata).
- Register: `machines-register/AddMachine.tsx` (`useAddMachine`: primary button for `settings.lists`, full-page `Form`), fields in `add-machine.ts`. Rereads at 0, 3 and 8 s because figures recompute a few seconds after a change (checked locally).
- Plant settings sheet declares the new keys hidden. Park adds "Breakdown log pulse tiles" (row 52, asked by the Desk thread).
- Tests: `apps/server/test/add-machine.test.ts` (Docker), `add-machine.test.ts`. Seed `plan/review-b5c-seed`: ADR 0209.

## Done before

- PR 1019 (batch 1), 1021 (batch 2 Today), 1022 (batch 3 Settings), 1023 (batch 4 tables scroll), 1027 (row 40 Back keeps the place), batch 5a register layout, batch 5b document number + old export.

## Next

- 5d: register drill-downs (31), timeline hover (35), factory map (38).
- Batches 6, 8, 9. Rows on hold: 11, 27, 28, 30, 49, 68, 77; proposals owed for 19, 80, 81.
- Not checked in a browser on Cosmos: Back on a phone (touch stops the scroll restore by design).
