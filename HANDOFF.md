# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-22 · **By:** project thread "Rebuild the Desk per Bhaven's review" · **Branch:** claude/project-thread-fjdzs1

## This PR: Bhaven's demo note D4 (ADR 0219)

- After a transfer to a named person, only they may pick the job up: `availableActions` (`packages/domain/src/actions.ts`, `mayPickUp`) and the `start` command (409 "Handed over to someone else") agree.
- A supervisor re-routes a handover with Assign (`assign.ts` also sets `transferToPersonId` while handed over). A transfer to nobody (a shift) stays open to anyone.
- The transfer event keeps `payload.toPersonId`; the detail reply's `toPersonId` covers transfer too, so the history reads "· to <name>".
- Seed `plan/d4-pickup-seed` (main merged in after 1135, tip 139d670): ADR 0219, RESERVED row DeskC (ADRs 0295–0299), replay test re-routes Bhavin's 2 pickups by someone other than the named receiver.
- Tests: `packages/domain/test/transfer-pickup.test.ts`, e2e `ticket-transfer-pickup.spec.ts`.

## Next (same thread)

- D8 closed card machine twice; D5 Working now one card per ticket (+ Live board); D7 searchable dropdown in the kit; D1/D2 full history in WhatsApp + PDF (agree events with thread "Fix ticket times and follow-up tasks").

## Note

- `tools/*` vitest files need private data locally (`pnpm private-data:pull`, ADR 0241); CI has it.
