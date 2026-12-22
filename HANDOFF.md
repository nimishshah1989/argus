# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-22 · **By:** project thread "Rebuild the Desk per Bhaven's review" · **Branch:** claude/project-thread-fjdzs1

## This PR: Bhaven's demo notes D5, D8, D7, D1, D2 + bug-sweep people lists (ADRs 0295–0298)

- D8: `team-adapter.ts` `row()` defaulted the second line to the machine (Mine/Team Closed, Team Cancelled); now the problem (+ "Repair <time>" when closed).
- D5: Working now = one card per ticket (`jobsOf()` in `team-model.ts`), people "Name · Role · minutes"; Live board "On it: Asha (Lead), …" (`board/attend.ts`).
- D7: kit `ui/v2/search-select.tsx` (`SearchSelect`) + `choice-control.tsx` (≤12 native menu, 13+ searchable); CodePicker's search box removed; floor Other work "Where?" is one field; phone: list kept above the keyboard (`useRoom`, `lift()`).
- D1/D2: `packages/shared/src/ticket-history.ts` (history words + `historyLines`) feeds `shareText(…,'full')` `config.story` and the PDF "Work timeline" (`reports/pdf-template.ts`, tickets `ticketStory()`); resume note stored as text; update/pause `spare`, `expectedOn` in payload and reply.
- ADR 0298: Hand to / pause hand-over / assign only to maintenance or vendor people who don't sign in only as operator, board or plant head (server 422, `tickets/targets.ts`); Done By / Supported By list repair teams; Done By starts with lead, else the closer who worked it.
- Seed chain `plan/d5-d8-seed` → `plan/d7-search-select-seed` → `plan/d1-d2-history-seed` (main merged in, tip 2a0a058).

## Next

- PR 1145 (clock-minute figures) is on hold for Nimish; if it changes `ticket.figures`, the message and PDF need no change.

## Note

- `tools/*` vitest files need private data locally (`pnpm private-data:pull`, ADR 0241); CI has it.
