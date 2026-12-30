# Handoff: check figures that look contradictory (30 Dec 2026)

Thread "Check figures that look contradictory" (coordinator, after the 29 Dec night design sweep). Traced on a local
demo copy (`pnpm demo:create`, engine reply from `/api/v1/analytics/figures`).

## Findings

1. Breakdown hours (Today 1,113 h vs Problems 620 h vs Money Matters 622 h on the local demo). Not a fault.
   Today's Total downtime sums every machine (CNC 622 + conventional 228 + process 122 + utility 128 + DG 14).
   Problem analysis and Money Matters both read `analyzeProblems`, CNC (`isProduction`) only, PM left out. Their
   small gap is the demo adding breakdowns between two reads (363 then 367 breakdowns). Labels fixed in this PR.
2. Fix Finder "80 similar" vs 15 rows. Not a fault: `EVIDENCE_LIMIT` 80 counts, `ROW_LIMIT` 15 lists the closest.
   The headline now adds "The 15 closest are listed below." Seed: plan/figures-labels-seed.
3. PM compliance 100 % beside "Planned, late" jobs: a counting gap. PR 1297 judges the plan's next due for a machine
   with no open date and no open job (Cosmos-size copy 100 % to 93.3 %). Held until Nimish has heard it.
4. Work flow "Paused 0 min in all" beside 2 paused jobs: a pause still running counted 0 min. PR 1297 runs it to now.

## Blocked

Nothing.
