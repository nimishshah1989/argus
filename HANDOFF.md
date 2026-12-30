# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-30 · **By:** project thread "Add machines from photos" · **Branch:** claude/project-thread-ua58jp

## This PR: online values proved by their page; plate request no longer stopped (ADR 0384)

- Demo test 30 Dec ~06:30Z: Nova cited nothing when answering in JSON, so every lookup value was dropped; a null entry
  refused a whole answer; the plate task's word "floor" (the demo floor login) tripped the redaction scan.
- Now: candidates need an https page and a quote; `checkOnPages` opens each page once and keeps the first backed value
  per spec; null/empty entries skipped in the schema; plate task reworded. Versions plate.3 / lookup.3.
- Seed: plan/lookup-page-proof-seed (ADR 0384, machine-plate.test.ts, lookup-on-bedrock.test.ts).

## Blocked

- Prod account Bedrock quotas held at 0 by AWS's new-account verification (defaults 8M / 100M TPM). Basic support has
  no Support API; if still 0, Nimish opens a Service limit increase case in the console.

## Next

- After deploy: re-test on the demo (Haas VF-2, Mazak QT 250, DMG Mori NLX 2500 = AI-1..3; plate on AI-2).
- Keys uptimo-lookup in both accounts made 30 Dec 06:08Z / 06:11Z: replace by 30 Mar 2027.
- Re-score plates on real plant plates; "Add photos" on the machine page.
