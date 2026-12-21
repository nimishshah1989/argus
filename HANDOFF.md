# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-21 · **By:** project thread "Make every page load under a second" · **Branch:** claude/project-thread-p8zmn9

## This PR: Gujarati catalogue out of every page start (speed, part 6)

- packages/shared/src/i18n split into `en.ts` and `gu.ts` (index.ts re-exports both, API unchanged); shared/config.ts imports `./i18n/en.js`.
- apps/web/src/i18n/index.ts starts with English only; `setLanguage('gu')` fetches `@uptimo/shared/i18n/gu` first; `applyOverrides` keeps the overrides and lays them on once Gujarati arrives. With Gujarati off, `applyConfigLanguage` sets English without reading /config (that read was a second /config fetch on every start).
- vite.config.ts: a `gu` chunk group (includeDependenciesRecursively false, or the group swallows the English); settings registry loads TranslationsView lazily (it imports the Gujarati).
- Startup JS 456 -> 430 KB gz. Local phone Lighthouse (same machine, alternating builds): Floor 55-64 -> 73-74, Today 54-60 -> 59-67, Breakdowns 51-55 -> 60-61. Local LCP is not comparable to the demo (vite preview does not compress).
- Tried and dropped: every plant settings view lazy (main 168 -> 141 KB gz) scored worse (Floor 63-69); not in this PR.
- Test: `apps/web/src/i18n/gujarati-lazy.test.ts`.

## Done before (same thread)

- PR 1058 Fix Finder/Compare load once per data change; PR 1050 no engine runs in API reads; PR 1040 figures reply cache + ETag; PR 1042 lazy pages (main 383 -> 168 KB gz); PR 1044 drill by primary key + daily warm keeps priorDate.

## Next

- Whole-plant loads still in requests: report PDF/workbook/audit pack (~1.2 s). Phone Lighthouse: Today 72, Breakdowns 77, Floor 82 (targets Floor 90, others 80). RDS db.t4g.micro 86 MB free (Nimish's call). Re-measure 22 Dec 11:30 IST (scheduled).
