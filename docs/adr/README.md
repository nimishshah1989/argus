# Decisions

One page per irreversible or expensive-to-reverse decision. Each records the context, the decision, what was rejected and why, and the consequences. Start with:

- `0001-stack.md` — own TypeScript stack, not the Atlas fork
- `0002-outside-services.md` — AWS, Meta, Sarvam, push, error tracking, and the data-protection note
- `0003-auth.md` — hand-rolled sessions or better-auth, decided by the M0 spike
- `0004-commercial-layer-deferred.md` — billing, self-serve and plan enforcement come after the product
- `0005-accessibility-test-adapter.md` — dev-only axe Playwright checks for user-facing slices
- `0006-jobs.md` — pg-boss delayed jobs, one shared instance and the migration ledger
- `0007-claude-for-ai-and-onboarding.md` — Claude (option C) for AI features, with the data-protection note; a Claude session only to clean Cosmos's history
- `0008-workbook-writer.md` — our own data-only xlsx writer (zipped OOXML), not SheetJS CE or ExcelJS
- `0009-fullcalendar.md` — FullCalendar 7.1.5 (MIT), lazily loaded, for the PM calendar; the prototype and the no-dependency fallback
- `0010-adopt-the-loop.md` — the build process moves from pstack to the loop; the repo's own design system stays
- `0011-adoption-blueprint.md` — PROJECT.md written from the code as built; milestones M1–M5; built screens snapshotted as wireframes
- `0040-kit-only-prs-need-no-screen.md` — `Screens: none (kit only)` passes loop-guard when every changed file is kit, changelog or handoff
- `0041-gujarati-switch-per-phone.md` — Gujarati's `GUJARATI_ON` switch is `localStorage["uptimo.gujarati"] === "on"`, read once at load (e2e option `gujaratiOn`)
- `0041-sweep-706-batch-map.md` — sweep #706 in four batch tickets: which kit piece goes on which page
- `0043-sweep-706-addendum.md` — machine out of batch A, ranked bars mapped, the dashboard quadrant swap gated on Nimish's yes
- `0063-every-year-feeds-trends-and-a-year-picker.md` — the data-from date keeps the headlines; forecasts, history figures and month trends read every year; `?years=` on the figures read; one `YearPicker` in the shell; kit lines draw year over year
- `0064-live-breakdowns-count-and-report-charts-read-every-year.md` — A1 reads `breakdownLog` (history plus live, a live duplicate of a history row counted once); the monthly and annual report month charts read every recorded year
- `0065-charts-fit-their-card-and-long-text-folds.md` — named chart rows size by count; no sideways chart scroll; year over year only for one series; lone card spans its row; long table text folds; "On this page" lists a title once
- `0067-the-site-shows-real-data-only-and-screens-refresh.md` — no gallery and no fixture code on the deployed site; the Machine page refreshes with the figures
- `0068-every-figure-counts-the-apps-own-breakdowns.md` — one counted log (history plus the app's own breakdowns on production machines) for every figure that read history rows; the Shift KPIs platform column stays history only; live rows numbered after the import
- `0069-ci-runs-on-every-push-to-main.md` — `ci.yml` also runs every suite on each push to main; main runs were never cancelled (superseded by ADR 0071); deploy does not wait for it (yet)
- `0070-insights-on-recorded-data.md` — thirteen insights on data recorded but never analysed, as `@uptimo/domain/insights` beside the figure registry; served per request; placed in ADR 0072's slots
- `0071-ci-on-main-keeps-the-newest-run.md` — a newer push to main cancels the older main CI run (changes ADR 0069 point 2)
- `0072-issues-first-pages-one-inbox-five-questions.md` — pages lead with a verdict, at most three Fix-first cards, one switch chart, then "All the numbers"; warning tags only on a breach; one action inbox; Breakdown explorer; five-question menu
- `0073-signed-in-calls-are-rate-limited-per-session.md` — a signed-in call counts against its session, 1000 a minute; every non-health call also against its address, 10000 a minute; sign-in and public caps stay per address
- `0074-request-database-limits.md` — HTTP requests use their own pool with a 30 s statement limit and 60 s idle-transaction limit; jobs and the engine keep an unlimited pool
- `0075-one-menu-named-rail-open-index-vendors-apart.md` — one menu (the rail), the rail named on wide screens, "On this page" lists only open sections, vendor teams counted apart from people
- `0076-redact-first-names-and-respect-suffixes.md` — the redactor also removes a first name alone and "-bhai" / "-ben" forms; the engine's text readers skip placeholders
- `0077-insights-on-question-pages.md` — the thirteen insights on the question pages that ask them, in one "What the records also show" card after the chart and before "All the numbers"; Today's inbox takes the server's items; a thin or quiet insight is one grey line
- `0078-five-question-pages-every-surface-under-one.md` — five question pages, every surface placed under one question, each page showing only its own tabs (the approved map)
- `0079-weekly-dump-reads-through-app-backup.md` — the weekly dump reads through a read-only `app_backup` role
- `0080-no-on-this-page-index.md` — no "On this page" rail or jump menu on any page; a page's sections stay in the search and a pasted `#section` link still lands
- `0081-drawer-floats-over-the-page-below-1440.md` — from 761 to 1439 px the open drawer floats over the page's right edge, so the page keeps its width; from 1440 px it still reflows the page
- `0082-work-foundation-model.md` — migration 0017: eleven tables for spares, the PM workflow, the manpower planner, conversation and dashboards (D17's budget becomes 51, its rule stays); eleven asked-for tables live in existing ones; production shifts are a setting
- `0083-bhavins-tool-is-the-screen-spec.md` — Nimish, 14 Dec: for new screens that follow Bhavin's tool, threads record the wireframe approval on his behalf; not for locked phone flows, General Work or real-data loads, and no other guard is bypassed
- `0125-conversation-on-work.md` — conversation on work: shared photos and documents keep their bytes in the `file` row (10 MB, migration 0060), allowed types by first bytes, direct conversations as a thread kind, who reads a thread, system lines from ticket events, push plus a live stream (not end-to-end encrypted, not peer-to-peer), retention per company, audited withdrawals and export
