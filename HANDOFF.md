# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-30 · **By:** project thread "Add machines from photos" · **Branch:** claude/project-thread-ua58jp

## This PR (1306): AI consent per feature, recorded with its letter (ADR 0381)

- `ai.consent.features` (optional): a granted consent opens only the listed features; absent = every feature.
  `gateRealCalls(tx, tenant, config, feature)`: every caller names its feature.
- `pnpm ai:consent <slug> --letter <pdf|jpg|png> --signed-on <day> --by <admin> [--features machine_plate]`
  (`--withdraw`); letter kept as a `document` file "AI consent letter"; audit `ai.consent.record|withdraw`.
- Demo: reset.sh copies `/argus-demo/anthropic-api-key`; Bedrock on only with `bedrock-api-key` + `ai-price-input`
  - `ai-price-output` (missing prices stop the server). The invented demo company has AI consent; trials none.
- Plate reading needs Bedrock ap-south-1 and an `in.` model profile (inference stays in Mumbai/Hyderabad).
- Seed: plan/ai-consent-seed (ADR 0381, RESERVED, apps/server/test/ai-consent.test.ts).

## Next

- Nimish: keys (switch-on guide /mnt/project-files/machine-photos/switch-on.md), Bhaven's signed letter
  (consent-letter.pdf there). Then `pnpm ai:consent cosmos ... --features machine_plate` on the Cosmos server.
- "Add photos" button on the machine page (address already works: ?photos=<machine id>).
- Accuracy on ~30 real plates from Bhaven. Unverified: no real Bedrock or Anthropic call made from here.
