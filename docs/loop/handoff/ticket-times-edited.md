# Handoff: close screen on corrected tickets

- Demo tester (22 Dec): every demo sample ticket has an `edit` event ("the stop was reported earlier"), and `edit` made the close screen fall back to the three domain figures.
- Fix: `edit` is no longer irregular in `components/closeTimeline.ts`. A correction never rewrites the log the stretches read (DOMAIN: events are history), the stretches use the ticket's current report time, and hand-set minutes are still caught by `figures.overridden`.
- When the screen does show three boxes on a stopped ticket, a line says why (machine ran again / cancelled, disputed or kind changed / minutes set by hand): `CloseTimeline.why`, keys `closes.why.*`.
- Not changed: the minor rounding differences the tester saw (close screen Response 2 vs Facts 1 on one ticket; stretch minutes against clock times hide seconds).
- Tested: closeTimeline tests (new closeTimeline-edit.test.ts), web ticket + shared vitest, tsc, eslint.
