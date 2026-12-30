# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-30 · **By:** project thread "Add machines from photos" · **Branch:** claude/project-thread-ua58jp

## This PR (1314): plate reading and the lookup on Bedrock models, page check (ADR 0383)

- Nimish 30 Dec 05:02Z: no Anthropic funding. Plates: Qwen3-VL (`qwen.qwen3-vl-235b-a22b`, Mumbai, trial 61/64).
  Lookup: Nova 2 Lite Web Grounding (US, make+model). New `ai/converse.ts`, runtime route `plate`.
- Every online value: server opens the cited page (`machine-photos/page-check.ts`), keeps it only if the page names the
  model and prints the figure beside its unit. Seed: plan/lookup-bedrock-seed.

## Next

- Live (30 Dec 05:10Z): Bedrock key on demo (SSM /argus-demo/bedrock-api-key) and Cosmos/Resource (secret
  uptimo/staging). Key IAM users need `bedrock:InvokeTool` on system-tool/amazon.nova_grounding (explicit deny today in
  AmazonBedrockLimitedAccess): swap for a narrow policy, staging first, old policy saved. Claude on Bedrock waits on
  Amazon's account check (form sent 04:57Z); nothing needs it now.
- Then: live test on the demo, re-score on real plates from the plant, "Add photos" button on the machine page.
