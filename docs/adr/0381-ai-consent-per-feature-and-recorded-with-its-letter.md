# 0381 — AI consent may cover named features, and is recorded with its signed letter

Date: 30 Dec 2026 · Thread "Add machines from photos". Switching plate reading on (ADR 0380) showed two gaps: the
product had no way at all to record a company's AI consent (D22 says admin-only, audited, with the signed file, and no
write path was ever built), and a consent was all or nothing, so a company could not agree to plate reading without
also agreeing to ticket diagnosis, document reading and the manuals. The coordinator asked (30 Dec 03:09Z) that a
consent can cover plate reading alone.

## Decision

1. **`ai.consent` gains an optional `features` list** (the names of `AI_FEATURES`). A granted consent opens only the
   features it lists; without the list it opens every feature, as every consent before this ADR read. `gateRealCalls`
   now takes the feature it gates, and every caller names its own (`diagnosis`, `manual_hint`, `manual_answer`,
   `setup_read`, `machine_plate`). The online lookup still needs no consent (ADR 0380); voice keeps `speech.consent`.
2. **`pnpm ai:consent <slug> --letter <file> --signed-on <day> --by <admin> [--features ...]`** records it from the
   operator's side: the company's own admin login is named as who received it (only an admin may), the letter (PDF,
   JPEG or PNG, up to 10 MB) is kept in the company's files as a document named "AI consent letter", the setting is
   written and the change goes to the audit log (`ai.consent.record`, `ai.consent.withdraw` with before and after).
   `--withdraw` keeps the record and marks it withdrawn; the next call is refused. It runs like `company:new`
   (owner login, `--allow-remote`, `--production-confirm`). An in-app consent page stays out of scope until it has a
   wireframe Nimish approves.
3. **The invented demo company gets a consent for every feature** in the nightly rebuild (wording version
   `demo-invented`, made-up file and recorder ids), so its AI features work once the demo server has keys. A
   prospect's trial is a real company and gets none. The demo reset copies the Anthropic key and, only when the Bedrock
   key and both prices are all there, switches Bedrock on in Mumbai (without the prices the server would not start).

## Consequences

- A company that signs for plate reading alone gets `--features machine_plate`; ticket diagnosis and the rest stay
  off for it even though the server has a key.
- No migration: `setting` and `file` already hold both. Consent recorded before this ADR keeps working unchanged.
