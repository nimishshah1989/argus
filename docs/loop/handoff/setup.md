# Company setup (ADR 0135) — handoff

**Updated:** 2026-12-14 · **By:** project thread "Build company setup with templates"

## Merged or in review

- Server (PR 942): `GET /api/v1/setup`, `GET /api/v1/setup/templates/:step`, `POST /api/v1/setup/:step/preview` (file bytes, `application/octet-stream`), `POST /api/v1/setup/batches/:id/apply`. Steps: segments, groups, machines, shifts, people, pm-plans, glossary. Contract and templates: `packages/shared/src/setup.ts`. Code: `apps/server/src/modules/imports/setup/`. Test: `apps/server/test/setup-templates.test.ts` (invented data).
- Screen (second PR): `/settings/setup`, first entry under Plant in Settings. Code: `apps/web/src/screens/v2/setup/`. End-to-end proof: `apps/web/e2e/setup.spec.ts` makes a new tenant, loads six lists from files and opens Machines, People, Shifts and PM plans; a file with a foreign column is refused.
- Review fixes (second PR): whole-file refusal for a value under no heading, a CSV quote that does not close, a CSV that is not UTF-8; one upload of a step at a time; `import.purge` closes uploads left unloaded for a week; the kept reason on a people row names nobody.

## Next

- Reading PDFs into the same preview through `modules/ai` (ADR 0135 point 10); a Drive folder after that.
- A spares step once the `spare` table (migration 0017) is on main.
- Step 7 "Who sees what" opens `/settings/logins` until the access-map page exists; change `PAGE.access` in `screens/v2/setup/model.ts` then.

## Open

- `design/approved.json` has no S70 entry: the approval is Nimish's to record (`loop approve S70-company-setup`). The wireframe is a low-fidelity sketch and is behind the built screen (it says "steps done"; the screen counts lists with data).
- Document numbers per company (`DOC_REF` is a constant) are not part of setup yet.
- There is no page that lists segments on their own: the Segments step opens "Segments and groups", which shows each group with its segment.
- A new tenant's People count starts at 1: the admin who signs in is a person.
- `pnpm size` fails on main for `apps/web/src/api.ts` (410 lines); not caused here.
