# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-22 · **By:** project thread "Fix ticket times and follow-up tasks" · **Branch:** claude/project-thread-0oppxy

## This PR: Bhaven's 22 Dec app-testing notes D6, D3, D11 (words) — issue 1134

- D6 cause (BD-0550 on the demo, read-only): reported 20:08:56, first start 20:09:41, transfer 20:12, pickup
  20:14, pause 20:16:45 to 20:17:46. "Work started" showed `ticket.startedAt`, which a pickup overwrites (8:14);
  Response counts from the first start (1 min). Repair is the wall clock from the first start, pauses and pickup
  wait inside (DOMAIN §5, kept). Downtime 12 not 13: seconds hidden, each figure rounded on its own.
- Close screen: `components/closeTimeline.ts` lays out the stretches and rounds them together (largest remainder),
  so the boxes follow Bhaven's D6 definitions: Response, Repair (hands-on), Waiting (paused + pickup wait),
  Downtime = their sum (BD-0550: 1 + 9 + 3 = 13). Stored repair minutes and MTTR are unchanged. Anything irregular
  (running again, cancel, correction, dispute, upgrade) falls back to the domain's 3 boxes. Coverage rows: plan
  seed plan/ticket-times-seed (Nimish's yes on a card, 22 Dec 16:05Z).
- Ticket page: Work started = first start and who did it; "Waiting for production" fact from the sign-off.
- History: a done task reads "Task done"; handback_confirm / handback_dispute in words (`detail.timeline.*`, the
  `timeline.*` namespace is frozen); an unknown type falls back to "Update", never the raw name.
- Cosmos read-only: no app-closed breakdown has wrong minutes (1 PM close only); imported started times differ
  from the first event by under a minute on 237 rows, kept as recorded.
- D3: the stop rule is unchanged (downtime ends at maintenance's close or "machine running").
- Tested: tsc, eslint, vitest shared + web (tools/* need private data, pre-existing), local demo screenshot.

## Next

- PR 2 (D10, D11 approval): task Start/Done from the clock, machine-stopped question, follow-up downtime line.
- PR 3 (D9): pending tasks on the floor phone and Desk, keep-internal switch.
