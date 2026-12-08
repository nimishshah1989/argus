# 0066 — A support job is not a breakdown

Date: 8 Dec 2026 · Decided by: Nimish ("go ahead", 7 Dec), after the 7 Dec staging check against Bhavin's Analytics 1–4.

## Context

- Bhavin's 7 Dec export: his Breakdown Log holds only stopped machines. Of the 275 tickets in his 11 Nov ticket-app export, the 83 `stopped` ones with a report became log rows; the 31 `support` ones with a report (machine kept running, maintenance helped) never did.
- Argus counted those 31 support reports as breakdowns in every figure: about 22 extra breakdowns across 20 machines, and their minutes in BD hours, MTTR, MTBF and Manpower.
- Run on Bhavin's own 7 Dec log, the engine reproduces his A1, A2 and A3 exactly (every cell, category, age band and all 129 machines). So the gap was this rule, not the maths.

## Decision

`sourcedReports` (`packages/domain/src/analytics/rows.ts`), the one join every figure reads, leaves out a report whose ticket's kind is `support`. The report and the ticket stay in the database and in the ticket screens; only the analytics stop counting them.

## Consequences

- Proof: `packages/domain/test/support-not-breakdown.test.ts`; every answer-key test passes unedited (the key holds no support ticket).
- A support job's time no longer shows in Manpower or Team Focus either, as in Bhavin's platform. If the plant later wants to see support work, that is a separate figure, not a breakdown.

## Cost if wrong

Drop the `ticket.kind !== 'support'` test in `sourcedReports`.
