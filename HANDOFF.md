# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-30 · **By:** project thread "Add machines from photos" · **Branch:** claude/project-thread-ua58jp

## This PR: online lookup hidden everywhere; serial always checked by a person (ADR 0384 items 7-8)

- Demo re-test 30 Dec (57e7a43): lookup 0 kept for 3 models (Haas page behind Cloudflare; Mazak invented URLs; DMG
  impossible values). Plate: 2 right, 6 blank, 1 wrong (overstamped serial read as certain).
- Deploy scripts no longer write AI_LOOKUP (keys stay); add `AI_LOOKUP` back to refresh-env.sh / reset.sh to restore.
  Serial is never pre-ticked. Seed: plan/plate-serial-seed.

## Blocked

- Prod account Bedrock quotas 0 (new-account hold). Case 179861543600229 filed 30 Dec ~07:25Z (Qwen3-VL, Mumbai).

## Next

- After deploy: re-test on the demo (Haas VF-2, Mazak QT 250, DMG Mori NLX 2500 = AI-1..3; plate on AI-2).
- Keys uptimo-lookup in both accounts made 30 Dec 06:08Z / 06:11Z: replace by 30 Mar 2027.
- Re-score plates on real plant plates; "Add photos" on the machine page.
