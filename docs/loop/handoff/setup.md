# Company setup (ADR 0135) — handoff

**Updated:** 2026-12-14 · **By:** project thread "Build company setup with templates"

## Merged or in review

- Server (this PR): `GET /api/v1/setup`, `GET /api/v1/setup/templates/:step`, `POST /api/v1/setup/:step/preview` (file bytes, `application/octet-stream`), `POST /api/v1/setup/batches/:id/apply`. Steps: segments, groups, machines, shifts, people, pm-plans, glossary. Contract and templates: `packages/shared/src/setup.ts`. Code: `apps/server/src/modules/imports/setup/`. Test: `apps/server/test/setup-templates.test.ts` (invented data).

## Next

- The S70 screen at `/settings/setup` and the end-to-end spec (fresh tenant from the templates; a bad column refused).
- Reading PDFs into the same preview through `modules/ai` (ADR 0135 point 10); a Drive folder after that.
- A spares step once the `spare` table (migration 0017) is on main.

## Open

- `design/approved.json` has no S70 entry: the approval is Nimish's to record (`loop approve S70-company-setup`).
- Document numbers per company (`DOC_REF` is a constant) are not part of setup yet.
- `pnpm size` fails on main for `apps/web/src/api.ts` (410 lines); not caused here.
