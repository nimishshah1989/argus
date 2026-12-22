# Handoff: one minute rule for ticket figures (D6 rounding)

- Ask (coordinator, 22 Dec 17:17Z, from the demo tester): the close screen said Response 2 where the facts said 1. One rule, one shared function, so the close screen, ticket facts, history, PDF and WhatsApp print the same minutes and still add up. Display only.
- Rule chosen: the clock face. Every moment is read at its whole minute and a figure is the difference (`figures(input, { clock: true })`, `clockMinutes` in `packages/domain/src/figures.ts`). Stretches that meet add up exactly, each figure can be computed on its own (PDF, WhatsApp) and still match, and the minutes match the clock times printed beside them. Largest-remainder sharing (the old close screen) only adds up inside one screen.
- Cost: a figure can differ from the stored one by up to 1 minute (BD-0550 at 8:21 PM: 13 shown, 12 stored, exact 12.4).
- Where: web `components/shownFigures.ts` (ticket page facts, tiles, WhatsApp via `ticketModel`), `components/closeFinish.ts` + `closeTimeline.ts` (close screen), server `tickets/shown.ts` + `reports/shown-report.ts` (breakdown PDF; a report minute changed on the form prints as written).
- Not changed: the API's `ticket.figures` (the worker.js parity test, `work-the-ticket-replay`, checks them), stored minutes, breakdown log, machine history rows, Excel, MTTR. Those print stored minutes, so they can still differ by 1 minute from the ticket page. Changing that means changing stored minutes: Nimish's call.
- Imported history and planned work keep stored minutes everywhere.
- Seed `plan/shown-minutes-seed`: closeTimeline.test.ts (13 not 12; 11 not 10; shareMinutes test gone), registry.test.ts (clockMinutes).
- After PR 1144 merges: its `closeTimeline-edit.test.ts` expects downtime 12 at 8:21:20 PM; under this rule it is 13. Merge main into the seed and change that line there, then move Plan-base.
- Tested: domain, shared and web vitest (4,629 pass + new tests), server replay/pdf/tickets/drift/contract tests, typecheck, eslint, boundaries.
