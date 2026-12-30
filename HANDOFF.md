# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-30 · **By:** project thread "Review and fix every screen's design" · **Branch:** claude/project-thread-yj8ftn

## This PR (1309): plate reading and model lookup need no company consent (ADR 0382)

- Nimish 30 Dec 04:05Z: public data, no consent needed. `CONSENT_FREE = ['machine_plate', 'model_lookup']` in
  ai/gates.ts skips consent (and the production cap-setting rule; the monthly cap still applies via capReached).
- Admin switch `features.plateReading` (on unless false) in Settings > Company; off = both readings refused in words,
  "Add from photos" hidden. Plate note on step 1 says AI in India reads the photo.
- Seed: plan/plate-rule-seed (ADR 0382, scope doc, plate-reading-rule.test.ts, ai-consent + company-spec tests).

## Next

- Live state (30 Dec 04:10Z): Bedrock keys stored for demo (SSM /argus-demo/bedrock-api-key) and Cosmos (secret
  uptimo/staging, 13 keys). Blocked on Nimish: Anthropic use-case form in Bedrock (both accounts), Anthropic billing
  top-up before the lookup key. Cosmos is APP_ENV=production; ADR 0382 stands in for AI_RESIDENCY_RECORD for plate + lookup only.
- Demo reset waits for the Floor Mode phone test. "Add photos" button on the machine page next.
- Also on main: ## This PR (1308): rupee amounts right-aligned like the other numbers - screens/v2/printed-page/table.ts: a rupee amount ("₹ 1.84 cr", "₹ 61.43 lakh", "₹ 83,432") counts as numeric (right-aligned) and sorts by the rupees it stands for. Printed text unchanged. Seen on Money Matters. - Daytime shared rounds live on all three sites (d42b4a3): 1294 empty commentary, 1296 Category 9rem, 1298 one d
