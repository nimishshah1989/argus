# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-30 · **By:** project thread "Add machines from photos" · **Branch:** claude/project-thread-ua58jp

## This PR: sister models on one page give blank unless tied to the exact model (ADR 0384 item 6)

- Coordinator review of 1320: a dealer page naming VF-2 and VF-3/VF-2SS could pass a sister's figure. Now
  `familyMentions` finds same-letters-then-number models; with a sister on the page the nearest model named before
  the figure must be the exact one, else blank. Seed: plan/lookup-sister-seed. 1320 merged (cd22556f3).

## Blocked

- Prod account Bedrock quotas held at 0 by AWS's new-account verification (defaults 8M / 100M TPM). Basic support has
  no Support API; if still 0, Nimish opens a Service limit increase case in the console.

## Next

- After deploy: re-test on the demo (Haas VF-2, Mazak QT 250, DMG Mori NLX 2500 = AI-1..3; plate on AI-2).
- Keys uptimo-lookup in both accounts made 30 Dec 06:08Z / 06:11Z: replace by 30 Mar 2027.
- Re-score plates on real plant plates; "Add photos" on the machine page.
