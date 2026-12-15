# Page elevation (thread "Make Argus pages feel alive")

Goal: pages feel alive without leaving the design language (Nimish, 15 Dec 2026). He approved the full list as one package; this PR is the shared-kit layer.

## Done

- `apps/web/src/ui/v2/elevate.css` (new sheet, tokens only): denser rows, content-sized number columns in weight 600, taller cell bars, row accent edge, avatar disc, dashed empty edge, freshness text style.
- `entity-chip.tsx`: a person chip wears initials (`initialsOf`).
- `fresh-stamp.tsx` + `fresh.en.ts/fresh.gu.ts`: "Updated N min ago" in the header, from the newest query answer; draws nothing without a query client.
- Tests: `fresh-stamp.test.ts`. Existing tests untouched; typecheck, lint, ui + shared + tools suites pass.

## Not done (separate PRs, per-screen)

Bubble size = repair time with filters; bar + line combos on report and drill pages; cumulative top-50% row highlight in tables; stacked cause bars on OEM; the planner shift timeline (T4 has rules only, no screen). Catalogue: /mnt/project-files/bhavin/visual-catalogue/CATALOGUE.md.

## Unverified

Dark theme, Gujarati and phone widths were not screenshotted. Gallery baselines were not regenerated (they are made in the pinned Docker image), so gallery snapshot tests may need `pnpm gallery:update:docker`.
