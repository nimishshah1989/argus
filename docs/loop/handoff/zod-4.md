# Handoff: zod 4 and patched build tools (21 Dec 2026, PR 1104)

- zod 3.25.76 → 4.6.7 (Dependabot high GHSA-mrhx-c7xc-m3w5); its audit ignore is gone. ADR 0265 says what v3
  behaviour was kept and why (`z.guid()` for the old loose uuid check, two-argument `z.record`, `z.partialRecord`).
- `tools/openapi.ts` uses `z.toJSONSchema`; `zod-to-json-schema` is removed. `tools/openapi.test.ts` unchanged, passes.
- `pnpm.overrides` pin patched glob, minimatch, cross-spawn and terser, each only inside its vulnerable range. Drop an
  override once `pnpm why <name>` shows no parent below the patched version.
- ADR block 0249 was used by the PM dates thread, so this thread took 0265–0269 (RESERVED.md row "Secure2").
- Checked here: typecheck, lint, fast suite (4,990 pass; 4 files need private data, skipped in CI by
  `ARGUS_PRIVATE_DATA_OPTIONAL`), server suite with Postgres. Not checked here: e2e and gallery (CI runs them).
