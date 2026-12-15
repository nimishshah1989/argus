# Page elevation (thread "Make Argus pages feel alive")

Goal: pages feel alive without leaving the design language (Nimish, 15 Dec 2026). He approved the full list as one package; this PR is the shared-kit layer.

## Done

- `apps/web/src/ui/v2/elevate.css` (new sheet; colours, fonts and sizes come from the tokens): denser rows, content-sized number columns in weight 600, taller cell bars, row accent edge, avatar disc, dashed empty edge, freshness text style.
- `entity-chip.tsx`: a person chip wears initials (`initialsOf`).
- `sync-status.tsx` + `packages/shared/src/i18n/fresh.en.ts`/`fresh.gu.ts`: "Updated N min ago" in the header, from the newest answer of a query a mounted screen is reading; draws nothing without a query client.
- `cumulative-cut.ts`, `DataTable` `cut`/`cutNote`, `cutOf` in engine-table and printed-table: rows that together make half of an additive loss column (hours, breakdowns, cost) are shaded, with a line under the table saying so. Seen on the machines register (2 rows). Words in new namespace `elevate`.
- The freshness stamp lives in `sync-status.tsx` (a new .tsx would need KIT.md, which is protected).
- Tests: `fresh-stamp.test.ts`, `cumulative-cut.test.ts`. Existing tests untouched; typecheck, lint, ui + shared + tools suites pass.

## Not done (separate PRs, per-screen)

Bubble of problem groups (the dashboard bubble already has repair-time size, filters and zoom); bar + line combos on report and drill pages; a running-% column beside the shaded rows; stacked cause bars on OEM; people-by-month matrix on Manpower; the planner shift timeline (T4 has rules only, no screen). Catalogue: /mnt/project-files/bhavin/visual-catalogue/CATALOGUE.md.

## Unverified

Dark theme, Gujarati and phone widths were not screenshotted. Gallery baselines were not regenerated (they are made in the pinned Docker image), so gallery snapshot tests may need `pnpm gallery:update:docker`.
