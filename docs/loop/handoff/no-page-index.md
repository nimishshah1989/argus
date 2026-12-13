# Handoff: no "On this page" index (ADR 0080)

- Seed `plan/no-page-index-seed`: ADR 0080, `apps/web/src/ui/v2/shell.tsx` (Body draws no rail or jump menu; usePageIndex keeps sections for the search), gallery spec `v2-problem-analysis.spec.ts` now asserts the index is gone, that search lists a part, and that a pasted `#section` still reaches it.
- Build: this handoff and the changelog fragment.
- Checked locally: `pnpm typecheck` clean; vitest `apps/web/src/ui` 404 passed; gallery `v2-problem-analysis`, `v2-action-center-rail`, `desk-order` 12 passed.
- Unverified: browser e2e (CI only); a look on staging.
- `on-this-page.tsx` stays in the kit (its `useSections` lands pasted links); `OnThisPage` and `useCurrent` are now unused by the shell.
- Screens: S01 (the shell) and S12 (its gallery spec).
