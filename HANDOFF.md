# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-30 · **By:** project thread "Add machines from photos" · **Branch:** claude/project-thread-ua58jp

## This PR (1316): the lookup signs with its own access key (ADR 0383)

- Org SCP p-z1rjqdgl denies Bedrock bearer keys in US regions; signed calls allowed. `ai/sigv4.ts` (AWS test vector),
  lookup on with AI_LOOKUP=on + AWS_LOOKUP_ACCESS_KEY_ID/SECRET; demo reset copies /argus-demo/lookup-*.
- 1314 merged (52bb3bde7): plates on Qwen3-VL Mumbai, server page check. Seed: plan/lookup-signing-seed.

## Next

- After merge: IAM user uptimo-lookup (policy uptimo-bedrock-runtime) + access key per account; demo SSM
  lookup-access-key-id/secret then reset release; prod secret uptimo/staging gets AI_LOOKUP=on + the two keys, then
  redeploy. Rotate every 90 days. Nimish's yes: 30 Dec 05:31Z ("get all of this live").
- Then: live test on the demo, re-score on real plates from the plant, "Add photos" button on the machine page.
